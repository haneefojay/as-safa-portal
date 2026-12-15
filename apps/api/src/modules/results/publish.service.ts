import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type EditWindowRequest,
  ErrorCode,
  MAX_EDIT_WINDOW_DAYS,
  normaliseNigerianPhone,
  type Publication,
  type PublicationSms,
  type PublishReadyRequest,
  type PublishReadyResponse,
  type PublishRequest,
  type ReportCard,
  type UnpublishRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { IdempotencyService } from '../../infra/idempotency/idempotency.service';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { ReportCardService } from '../report-cards/report-card.service';
import { SmsService, toStatusCounts } from '../sms/sms.service';
import { type PublishSmsCounts, PublishSmsService } from './publish-sms.service';
import { loadTerm, lockClassTerm, type TermScope } from './results-scope';
import { completenessOf, ReviewService } from './review.service';

type Db = PrismaService | Tx;
type Scope = { classId: string; termId: string };

/** A class of a few hundred snapshots stays well inside this. */
const PUBLISH_TX_TIMEOUT_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const PUBLICATION_INCLUDE = {
  publishedBy: { select: { displayName: true, loginId: true } },
  unpublishedBy: { select: { displayName: true, loginId: true } },
} as const;

type PublicationRow = Prisma.ResultPublicationGetPayload<{ include: typeof PUBLICATION_INCLUDE }>;

const nameOf = (user: { displayName: string | null; loginId: string } | null) =>
  user ? { name: user.displayName ?? user.loginId } : null;
const iso = (date: Date | null) => (date ? date.toISOString() : null);

/** The publication row as written after publish, for the BE-6 extension point. */
export type PublishedPublication = Pick<
  PublicationRow,
  'id' | 'classId' | 'termId' | 'version' | 'publishedAt'
>;

/**
 * Publish and unpublish one class for one term (ADR-0010, BE-4.5). Every write holds the
 * class-term advisory lock exclusively, so no score or comment save lands between the
 * completeness check and the snapshots.
 */
@Injectable()
export class PublishService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly reportCards: ReportCardService,
    private readonly review: ReviewService,
    private readonly publishSms: PublishSmsService,
    private readonly sms: SmsService,
  ) {}

  async get(scope: Scope, db: Db = this.prisma): Promise<Publication> {
    const { className, term } = await this.classAndTerm(db, scope);
    const row = await db.resultPublication.findUnique({
      where: { classId_termId: scope },
      include: PUBLICATION_INCLUDE,
    });
    const snapshots = row
      ? await db.reportCardSnapshot.count({
          where: { publicationId: row.id, version: row.version },
        })
      : 0;
    return {
      id: row?.id ?? null,
      classId: scope.classId,
      className,
      term: {
        id: term.id,
        name: term.name,
        sessionName: term.sessionName,
        isActive: term.isActive,
      },
      status: row?.status ?? 'UNPUBLISHED',
      version: row?.version ?? 0,
      publishedAt: iso(row?.publishedAt ?? null),
      publishedBy: nameOf(row?.publishedBy ?? null),
      unpublishedAt: iso(row?.unpublishedAt ?? null),
      unpublishedBy: nameOf(row?.unpublishedBy ?? null),
      unpublishReason: row?.unpublishReason ?? null,
      forced: row?.forced ?? false,
      forceReason: row?.forceReason ?? null,
      snapshots,
      editableUntil: iso(row?.editableUntil ?? null),
      sms: row && row.version > 0 ? await this.smsSummary(db, row.id, row.version) : null,
    };
  }

  /** POST …/publish with an Idempotency-Key: a retry replays the first response. */
  async publish(
    auth: AuthContext,
    scope: Scope,
    body: PublishRequest,
    key: string | undefined,
  ): Promise<Publication> {
    return this.idempotency.run(
      {
        userId: auth.userId,
        route: `POST /classes/${scope.classId}/terms/${scope.termId}/publish`,
        key,
        body,
      },
      () => this.publishOnce(auth, scope, body),
    );
  }

  /**
   * The publish transaction (ADR-0010): lock, check completeness (409 RESULTS_INCOMPLETE
   * unless forced with a reason), set PUBLISHED with the next version, store one snapshot per
   * student, audit, then the BE-6 hook, all in one transaction.
   */
  private async publishOnce(
    auth: AuthContext,
    scope: Scope,
    body: PublishRequest,
  ): Promise<Publication> {
    const smsIds = await this.prisma.$transaction(
      async (tx) => {
        await lockClassTerm(tx, scope, 'exclusive');
        const data = await this.reportCards.buildClassViewModels(scope.classId, scope.termId, tx);
        const current = await this.lockPublicationRow(tx, scope);
        if (current.status === 'PUBLISHED') {
          throw new AppException(
            409,
            ErrorCode.ALREADY_PUBLISHED,
            'These results are already published.',
          );
        }
        if (data.roster.students.length === 0) {
          throw new AppException(409, ErrorCode.RESULTS_INCOMPLETE, 'This class has no students.');
        }
        if (data.blockers.length > 0) {
          // Signatures and attendance cannot be skipped, even with "publish anyway" (ADR-0021).
          throw new AppException(
            409,
            ErrorCode.RESULTS_INCOMPLETE,
            data.blockers.map((b) => b.message).join(' '),
            data.blockers.map((b) => ({ path: ['blockers', b.code], message: b.message })),
          );
        }
        const completeness = completenessOf(data);
        const missing = data.roster.students.flatMap((s) => {
          const c = completeness.students.get(s.enrollmentId);
          if (!c || c.complete) return [];
          const items = [
            ...(c.missingSubjects.length ? [`${c.missingSubjects.join(', ')} not complete`] : []),
            ...(c.missingComment ? ['no class teacher comment'] : []),
            ...(c.missingConduct ? ['conduct and attendance not complete'] : []),
          ];
          return [
            {
              path: ['students', s.enrollmentId],
              message: `${s.lastName} ${s.firstName}: ${items.join('; ')}.`,
            },
          ];
        });
        if (missing.length > 0 && !body.force) {
          throw new AppException(
            409,
            ErrorCode.RESULTS_INCOMPLETE,
            `${missing.length} student(s) have missing items. Complete them, or publish anyway with a reason.`,
            missing,
          );
        }
        const forced = missing.length > 0;
        const now = new Date();
        const version = current.version + 1;
        const published = await tx.resultPublication.update({
          where: { id: current.id },
          data: {
            status: 'PUBLISHED',
            version,
            publishedById: auth.userId,
            publishedAt: now,
            forced,
            forceReason: forced ? (body.forceReason ?? null) : null,
            // Publishing closes any correction window.
            editableUntil: null,
          },
        });
        await tx.reportCardSnapshot.createMany({
          data: [...data.cards.values()].map((card) => ({
            publicationId: published.id,
            version,
            enrollmentId: card.student.enrollmentId,
            termId: scope.termId,
            payload: snapshotOf(card, version, now),
          })),
        });
        const texts = await this.afterPublishInTx(tx, published, {
          notifyParents: body.notifyParents,
          termName: data.term.name,
          cards: data.cards,
        });
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.RESULTS_PUBLISHED,
          entityType: AuditEntity.RESULT_PUBLICATION,
          entityId: published.id,
          before: { status: current.status, version: current.version },
          after: { status: 'PUBLISHED', version },
          meta: {
            classId: scope.classId,
            termId: scope.termId,
            students: data.cards.size,
            incompleteStudents: missing.length,
            forced,
            ...(forced ? { forceReason: body.forceReason ?? null } : {}),
            notifyParents: body.notifyParents,
            // Texts written (ADR-0020 §7); no names or phone numbers.
            updated: texts.counts.updated,
            positionOnly: texts.counts.positionOnly,
            firstTime: texts.counts.firstTime,
            smsSkipped: texts.counts.skipped,
          },
        });
        return texts.ids;
      },
      { timeout: PUBLISH_TX_TIMEOUT_MS },
    );
    await this.sms.enqueueAfterCommit(smsIds);
    return this.get(scope);
  }

  /**
   * BE-6.3, inside the publish transaction: when `notifyParents`, rotate the parent links of the
   * students to text (ADR-0020) and write their PENDING SmsLog rows (ADR-0013, ADR-0014). The
   * caller enqueues the returned ids after the commit.
   */
  protected async afterPublishInTx(
    tx: Tx,
    publication: PublishedPublication,
    options: { notifyParents: boolean; termName: string; cards: ReadonlyMap<string, ReportCard> },
  ): Promise<{ ids: string[]; counts: PublishSmsCounts }> {
    if (!options.notifyParents) {
      return { ids: [], counts: { updated: 0, positionOnly: 0, firstTime: 0, skipped: 0 } };
    }
    return this.publishSms.writeInTx(tx, publication, options.termName, options.cards);
  }

  /**
   * Parent texts of the current version (BE-6.3): its results texts, resends included. `skipped`
   * counts this version's students whose parent phone is not a valid mobile number.
   */
  private async smsSummary(
    db: Db,
    publicationId: string,
    version: number,
  ): Promise<PublicationSms> {
    const [groups, snapshots] = await Promise.all([
      db.smsLog.groupBy({
        by: ['status'],
        where: {
          kind: 'RESULTS_LINK',
          sourceId: publicationId,
          dedupeKey: { startsWith: `results:${publicationId}:${version}:` },
        },
        _count: { _all: true },
      }),
      db.reportCardSnapshot.findMany({
        where: { publicationId, version },
        select: { enrollment: { select: { student: { select: { parentPhone: true } } } } },
      }),
    ]);
    const counts = toStatusCounts(groups);
    return {
      pending: counts.pending + counts.queued,
      sent: counts.sent,
      delivered: counts.delivered,
      failed: counts.failed,
      undeliverable: counts.undeliverable,
      skipped: snapshots.filter((s) => !normaliseNigerianPhone(s.enrollment.student.parentPhone))
        .length,
    };
  }

  /** Unpublish (reason required): snapshots stay for history but are no longer served. */
  async unpublish(auth: AuthContext, scope: Scope, body: UnpublishRequest): Promise<Publication> {
    await this.prisma.$transaction(async (tx) => {
      await lockClassTerm(tx, scope, 'exclusive');
      await this.classAndTerm(tx, scope);
      const current = await tx.resultPublication.findUnique({ where: { classId_termId: scope } });
      if (current?.status !== 'PUBLISHED') {
        throw new AppException(409, ErrorCode.NOT_PUBLISHED, 'These results are not published.');
      }
      await tx.resultPublication.update({
        where: { id: current.id },
        data: {
          status: 'UNPUBLISHED',
          unpublishedById: auth.userId,
          unpublishedAt: new Date(),
          unpublishReason: body.reason,
        },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.RESULTS_UNPUBLISHED,
        entityType: AuditEntity.RESULT_PUBLICATION,
        entityId: current.id,
        before: { status: 'PUBLISHED', version: current.version },
        after: { status: 'UNPUBLISHED', version: current.version },
        meta: { classId: scope.classId, termId: scope.termId, reason: body.reason },
      });
    });
    return this.get(scope);
  }

  /**
   * Past-term correction (ADR-0010): teachers may edit a closed term's results until `until`
   * (at most 7 days ahead). Only while unpublished. Audited `results.editWindow.granted`.
   */
  async grantEditWindow(
    auth: AuthContext,
    scope: Scope,
    body: EditWindowRequest,
  ): Promise<Publication> {
    const until = new Date(body.until);
    const now = Date.now();
    if (until.getTime() <= now || until.getTime() > now + MAX_EDIT_WINDOW_DAYS * DAY_MS) {
      throw new AppException(400, ErrorCode.VALIDATION_FAILED, 'Check the date.', [
        {
          path: ['until'],
          message: `Choose a time in the next ${MAX_EDIT_WINDOW_DAYS} days.`,
        },
      ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await lockClassTerm(tx, scope, 'exclusive');
      const { term } = await this.classAndTerm(tx, scope);
      if (term.isActive) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          'This term is active: teachers can already edit it.',
        );
      }
      const current = await this.lockPublicationRow(tx, scope);
      if (current.status === 'PUBLISHED') {
        throw new AppException(
          409,
          ErrorCode.ALREADY_PUBLISHED,
          'Unpublish these results before opening them for corrections.',
        );
      }
      await tx.resultPublication.update({
        where: { id: current.id },
        data: { editableUntil: until },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.RESULTS_EDIT_WINDOW_GRANTED,
        entityType: AuditEntity.RESULT_PUBLICATION,
        entityId: current.id,
        before: { editableUntil: iso(current.editableUntil) },
        after: { editableUntil: until.toISOString() },
        meta: { classId: scope.classId, termId: scope.termId },
      });
    });
    return this.get(scope);
  }

  /**
   * "Publish all ready classes" (Q10): the per-class action in a loop, one transaction per
   * class. A class that stops being ready mid-way is reported as FAILED; the others go on.
   */
  async publishReady(
    auth: AuthContext,
    termId: string,
    body: PublishReadyRequest,
    key: string | undefined,
  ): Promise<PublishReadyResponse> {
    return this.idempotency.run(
      { userId: auth.userId, route: `POST /terms/${termId}/publish-ready`, key, body },
      async () => {
        const overview = await this.review.overview(termId);
        const items: PublishReadyResponse['items'] = [];
        for (const item of overview.items.filter((i) => i.readyToPublish)) {
          const scope = { classId: item.classId, termId };
          try {
            const publication = await this.publishOnce(auth, scope, {
              force: false,
              notifyParents: body.notifyParents,
            });
            items.push({
              classId: item.classId,
              className: item.className,
              outcome: 'PUBLISHED',
              version: publication.version,
              error: null,
            });
          } catch (error) {
            if (!(error instanceof AppException)) throw error;
            const response = error.getResponse() as { code: string; message: string };
            items.push({
              classId: item.classId,
              className: item.className,
              outcome: 'FAILED',
              version: null,
              error: { code: response.code, message: response.message },
            });
          }
        }
        return { items };
      },
    );
  }

  /** The publication row, created UNPUBLISHED (version 0) if missing, locked FOR UPDATE. */
  private async lockPublicationRow(tx: Tx, scope: Scope) {
    const { id } = await tx.resultPublication.upsert({
      where: { classId_termId: scope },
      create: scope,
      update: {},
      select: { id: true },
    });
    await tx.$queryRaw`SELECT id FROM "ResultPublication" WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.resultPublication.findUniqueOrThrow({ where: { id } });
  }

  private async classAndTerm(
    db: Db,
    scope: Scope,
  ): Promise<{ className: string; term: TermScope }> {
    const term = await loadTerm(db, scope.termId);
    const schoolClass = await db.schoolClass.findUnique({
      where: { id: scope.classId },
      select: { name: true },
    });
    if (!schoolClass) throw notFound();
    return { className: schoolClass.name, term };
  }
}

/** The stored card: the live view model marked PUBLISHED with its version and time. */
export function snapshotOf(card: ReportCard, version: number, publishedAt: Date): ReportCard {
  return {
    ...card,
    // Never stored: added when the card is shown, so removing it takes effect (ADR-0023).
    photo: null,
    status: 'PUBLISHED',
    generatedAt: publishedAt.toISOString(),
    publication: { version, publishedAt: publishedAt.toISOString() },
  };
}
