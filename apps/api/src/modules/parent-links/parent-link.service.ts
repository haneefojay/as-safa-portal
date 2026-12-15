import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  maskPhone,
  normaliseLoginId,
  normaliseNigerianPhone,
  type PublicReportCard,
  type ReportCard,
  upgradeReportCard,
  type SmsLogItem,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { EnvService } from '../../config/env.service';
import { AppException } from '../../infra/http/app.exception';
import { IdempotencyService } from '../../infra/idempotency/idempotency.service';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { ReportCardService, type SourcedReportCard } from '../report-cards/report-card.service';
import { loadCurrentSnapshot, lockClassTerm } from '../results/results-scope';
import { SettingsService } from '../settings/settings.service';
import { SmsService } from '../sms/sms.service';
import { generateParentToken, hashParentToken, isParentTokenFormat } from './parent-link-token';
import { PublicRateLimiter } from './public-rate-limit.service';
import { resultsMessage } from './results-message';

/** Cookie set after a correct Admission Number (Q19); its value is an opaque key in Redis. */
export const PARENT_VERIFY_COOKIE = 'asafa_plv';
export const PARENT_VERIFY_TTL_SECONDS = 30 * 60;
/** ADR-0014: 3 wrong Admission Numbers per link per 10 minutes, then 429. */
export const PARENT_VERIFY_MAX_FAILURES = 3;
export const PARENT_VERIFY_FAILURE_WINDOW_SECONDS = 10 * 60;

const verifyKey = (value: string) => `parent-verify:${value}`;
const verifyFailKey = (linkId: string) => `parent-verify-fail:${linkId}`;

export interface ResolvedParentLink {
  linkId: string;
  admissionNumber: string;
  sourced: SourcedReportCard & { published: NonNullable<SourcedReportCard['published']> };
}

/** The published card without ids or the Admission Number (`publicReportCardSchema`). */
export function toPublicReportCard(card: ReportCard): PublicReportCard {
  return {
    school: card.school,
    term: {
      name: card.term.name,
      sessionName: card.term.sessionName,
      nextTermBegins: card.term.nextTermBegins,
    },
    class: { name: card.class.name },
    student: { surname: card.student.surname, otherNames: card.student.otherNames },
    subjects: card.subjects.map((s) => ({
      name: s.name,
      test1: s.test1,
      test2: s.test2,
      exam: s.exam,
      total: s.total,
      grade: s.grade,
      classAverage: s.classAverage,
      position: s.position,
    })),
    summary: card.summary,
    gradeKey: card.gradeKey,
    affective: card.affective,
    attendance: card.attendance,
    comments: card.comments,
    signatures: card.signatures,
    photo: card.photo,
    show: card.show,
    publishedAt: card.publication?.publishedAt ?? card.generatedAt,
  };
}

/**
 * Parent results links (ADR-0014, BE-6.2). Tokens are created and rotated here, inside the
 * caller's transaction; only their sha256 is stored. A token resolves only while its link is
 * not revoked and the class is published with a snapshot for that student.
 */
@Injectable()
export class ParentLinkService {
  private readonly logger = new Logger(ParentLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly env: EnvService,
    private readonly settings: SettingsService,
    private readonly sms: SmsService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly limiter: PublicRateLimiter,
    private readonly reportCards: ReportCardService,
  ) {}

  /**
   * Revoke the active link for (enrollment, term), if any, and create a new one. Returns the
   * plain token: it must go into the SMS text and nowhere else.
   */
  async rotate(
    tx: Tx,
    enrollmentId: string,
    termId: string,
  ): Promise<{ id: string; token: string }> {
    const now = new Date();
    await tx.parentLink.updateMany({
      where: { enrollmentId, termId, revokedAt: null },
      data: { revokedAt: now },
    });
    const token = generateParentToken();
    const link = await tx.parentLink.create({
      data: { enrollmentId, termId, tokenHash: hashParentToken(token) },
      select: { id: true },
    });
    return { id: link.id, token };
  }

  /**
   * `rotate` for many students of one term at once (publish): revokes their active links and
   * creates one new link each. Returns enrollment id → plain token.
   */
  async rotateMany(tx: Tx, termId: string, enrollmentIds: string[]): Promise<Map<string, string>> {
    const tokens = new Map(enrollmentIds.map((id) => [id, generateParentToken()]));
    if (tokens.size === 0) return tokens;
    await tx.parentLink.updateMany({
      where: { termId, enrollmentId: { in: [...tokens.keys()] }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.parentLink.createMany({
      data: [...tokens].map(([enrollmentId, token]) => ({
        enrollmentId,
        termId,
        tokenHash: hashParentToken(token),
      })),
    });
    return tokens;
  }

  /** The link and its published card, or null (unknown, revoked or not published: all alike). */
  async resolve(token: string): Promise<ResolvedParentLink | null> {
    if (!isParentTokenFormat(token)) return null;
    const link = await this.prisma.parentLink.findUnique({
      where: { tokenHash: hashParentToken(token) },
      select: {
        id: true,
        enrollmentId: true,
        termId: true,
        revokedAt: true,
        enrollment: { select: { student: { select: { admissionNumber: true } } } },
      },
    });
    if (!link || link.revokedAt) return null;
    const snapshot = await loadCurrentSnapshot(this.prisma, {
      enrollmentId: link.enrollmentId,
      termId: link.termId,
    });
    if (!snapshot) return null;
    return {
      linkId: link.id,
      admissionNumber: link.enrollment.student.admissionNumber,
      sourced: {
        card: upgradeReportCard(snapshot.payload), // Written from reportCardSchema at publish.
        published: { publicationId: snapshot.publicationId, version: snapshot.version },
      },
    };
  }

  /**
   * The parent page's data. 404 for any token that does not resolve; 401
   * ADMISSION_NUMBER_REQUIRED when the second check is on and this browser has not passed it.
   */
  async open(token: string, cookies: unknown): Promise<ResolvedParentLink> {
    const resolved = await this.resolve(token);
    if (!resolved) throw notFound();
    if (
      (await this.settings.get('parentLink.requireAdmissionNumber')) &&
      !(await this.isVerified(resolved.linkId, cookies))
    ) {
      throw new AppException(
        401,
        ErrorCode.ADMISSION_NUMBER_REQUIRED,
        "Enter your child's Admission Number to see the results.",
      );
    }
    this.recordView(resolved.linkId);
    // The photo is added now, never stored with the card (ADR-0023).
    const card = await this.reportCards.withPhoto(resolved.sourced.card);
    return { ...resolved, sourced: { ...resolved.sourced, card } };
  }

  /**
   * Second check (Q19): a correct Admission Number returns a cookie value that unlocks this
   * link for 30 minutes. 404 when the check is off or the token does not resolve.
   */
  async verify(token: string, admissionNumber: string): Promise<string> {
    if (!(await this.settings.get('parentLink.requireAdmissionNumber'))) throw notFound();
    const resolved = await this.resolve(token);
    if (!resolved) throw notFound();
    const failKey = verifyFailKey(resolved.linkId);
    await this.limiter.assertBelow(failKey, PARENT_VERIFY_MAX_FAILURES);
    if (normaliseLoginId(admissionNumber) !== resolved.admissionNumber) {
      await this.limiter.increment(failKey, PARENT_VERIFY_FAILURE_WINDOW_SECONDS);
      throw new AppException(400, ErrorCode.VALIDATION_FAILED, 'Check the Admission Number.', [
        { path: ['admissionNumber'], message: 'This Admission Number does not match.' },
      ]);
    }
    const value = randomBytes(24).toString('base64url');
    await this.redis.client.set(verifyKey(value), resolved.linkId, 'EX', PARENT_VERIFY_TTL_SECONDS);
    return value;
  }

  private async isVerified(linkId: string, cookies: unknown): Promise<boolean> {
    const value =
      typeof cookies === 'object' && cookies !== null
        ? (cookies as Record<string, unknown>)[PARENT_VERIFY_COOKIE]
        : undefined;
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(value)) return false;
    return (await this.redis.client.get(verifyKey(value))) === linkId;
  }

  /** Fire and forget: a slow or failed update must not slow the parent's page. */
  private recordView(linkId: string): void {
    void this.prisma.parentLink
      .update({
        where: { id: linkId },
        data: { viewCount: { increment: 1 }, lastViewedAt: new Date() },
      })
      .catch((err: unknown) => this.logger.warn({ err }, 'Could not record a parent link view'));
  }

  /**
   * Admin: rotate one student's link and text it to the parent phone as it is now (e.g. after
   * correcting the number). One SMS per call; a retry with the same Idempotency-Key replays.
   */
  async resend(
    auth: AuthContext,
    enrollmentId: string,
    termId: string,
    key: string | undefined,
  ): Promise<SmsLogItem> {
    return this.idempotency.run(
      {
        userId: auth.userId,
        route: `POST /enrollments/${enrollmentId}/terms/${termId}/parent-link/resend`,
        key,
        body: {},
      },
      async () => {
        const ids = await this.prisma.$transaction((tx) =>
          this.resendInTx(tx, auth, enrollmentId, termId),
        );
        await this.sms.enqueueAfterCommit(ids);
        return this.sms.item(ids[0]!);
      },
    );
  }

  private async resendInTx(
    tx: Tx,
    auth: AuthContext,
    enrollmentId: string,
    termId: string,
  ): Promise<string[]> {
    const enrollment = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      select: {
        classId: true,
        sessionId: true,
        student: { select: { firstName: true, parentPhone: true } },
      },
    });
    const term = await tx.term.findUnique({
      where: { id: termId },
      select: { name: true, sessionId: true },
    });
    if (!enrollment || !term || term.sessionId !== enrollment.sessionId) throw notFound();
    // Serialises with publish and unpublish of this class and term.
    await lockClassTerm(tx, { classId: enrollment.classId, termId }, 'exclusive');
    const snapshot = await loadCurrentSnapshot(tx, { enrollmentId, termId });
    if (!snapshot) {
      throw new AppException(
        409,
        ErrorCode.NOT_PUBLISHED,
        "This student's results for this term are not published.",
      );
    }
    const phone = normaliseNigerianPhone(enrollment.student.parentPhone);
    if (!phone) {
      throw new AppException(
        409,
        ErrorCode.NO_VALID_PHONE,
        "The parent's phone number is not a valid mobile number. Correct it first.",
      );
    }
    const link = await this.rotate(tx, enrollmentId, termId);
    const template = await this.settings.get('sms.resultsTemplate', tx);
    const ids = await this.sms.createOutboxRows(tx, [
      {
        kind: 'RESULTS_LINK',
        sourceId: snapshot.publicationId,
        enrollmentId,
        dedupeKey: `results:${snapshot.publicationId}:${snapshot.version}:${enrollmentId}:resend:${link.id}`,
        phone,
        message: resultsMessage(template, {
          firstName: enrollment.student.firstName,
          termName: term.name,
          token: link.token,
          origin: this.env.get('APP_ORIGIN'),
        }),
      },
    ]);
    await this.audit.record(tx, {
      actor: actorOf(auth),
      action: AuditAction.PARENT_LINK_RESENT,
      entityType: AuditEntity.PARENT_LINK,
      entityId: link.id,
      meta: {
        enrollmentId,
        termId,
        publicationId: snapshot.publicationId,
        version: snapshot.version,
        phone: maskPhone(phone),
      },
    });
    return ids;
  }
}
