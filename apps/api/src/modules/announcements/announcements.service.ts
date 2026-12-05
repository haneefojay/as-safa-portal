import { Injectable } from '@nestjs/common';
import {
  ANNOUNCEMENT_REPEAT_WINDOW_MINUTES,
  type AnnouncementAudience,
  type AnnouncementList,
  type AnnouncementListQuery,
  type AnnouncementPreview,
  type AnnouncementPreviewRequest,
  AuditAction,
  AuditEntity,
  countSegments,
  ErrorCode,
  normaliseNigerianPhone,
  replacedCharacters,
  toGsmSafe,
  toSkipTake,
  type Announcement as AnnouncementItem,
  type AnnouncementSendInput as SendInput,
  type SmsStatusCounts,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { AppException } from '../../infra/http/app.exception';
import { IdempotencyService } from '../../infra/idempotency/idempotency.service';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AcademicService } from '../academic/academic.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { emptyStatusCounts, SmsService } from '../sms/sms.service';

type Db = PrismaService | Tx;

const ANNOUNCEMENT_SELECT = {
  id: true,
  message: true,
  audience: true,
  segments: true,
  recipientCount: true,
  createdAt: true,
  createdBy: { select: { id: true, displayName: true, loginId: true } },
} as const;

interface AnnouncementRow {
  id: string;
  message: string;
  audience: unknown;
  segments: number;
  recipientCount: number;
  createdAt: Date;
  createdBy: { id: string; displayName: string | null; loginId: string };
}

function toItem(row: AnnouncementRow, sms: SmsStatusCounts): AnnouncementItem {
  return {
    id: row.id,
    message: row.message,
    audience: row.audience as AnnouncementAudience, // Written from announcementAudienceSchema.
    segments: row.segments,
    recipientCount: row.recipientCount,
    createdAt: row.createdAt.toISOString(),
    createdBy: { id: row.createdBy.id, name: row.createdBy.displayName ?? row.createdBy.loginId },
    status: sms.pending + sms.queued > 0 ? 'SENDING' : 'DONE',
    sms,
  };
}

/**
 * SMS announcements to parents (BE-6.4). One text per distinct parent phone; the announcement,
 * its outbox rows and the audit row are written in one transaction and queued after commit.
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly sms: SmsService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /**
   * Distinct valid parent phones (E.164) of ACTIVE students enrolled in the current session.
   * A parent with three children gets one text. Phones that are not valid Nigerian mobile
   * numbers are left out.
   */
  async recipients(db: Db, audience: AnnouncementAudience): Promise<string[]> {
    void audience; // Only ALL for now (Q25).
    const session = await this.academic.currentSession(db);
    if (!session) return [];
    const students = await db.student.findMany({
      where: { status: 'ACTIVE', enrollments: { some: { sessionId: session.id } } },
      select: { parentPhone: true },
    });
    const phones = new Set<string>();
    for (const student of students) {
      const phone = normaliseNigerianPhone(student.parentPhone);
      if (phone) phones.add(phone);
    }
    return [...phones].sort();
  }

  async preview(input: AnnouncementPreviewRequest): Promise<AnnouncementPreview> {
    const gsmSafeMessage = toGsmSafe(input.message);
    const count = countSegments(gsmSafeMessage);
    const recipients = (await this.recipients(this.prisma, input.audience)).length;
    return {
      gsmSafeMessage,
      characters: count.characters,
      encoding: count.encoding,
      segments: count.segments,
      recipients,
      estimatedUnits: count.segments * recipients,
      replacedCharacters: replacedCharacters(input.message),
    };
  }

  /** `POST /announcements`: a retry with the same Idempotency-Key returns the same announcement. */
  async send(
    auth: AuthContext,
    input: SendInput,
    key: string | undefined,
  ): Promise<AnnouncementItem> {
    return this.idempotency.run(
      { userId: auth.userId, route: 'POST /announcements', key, body: input },
      async () => {
        const { id, smsIds } = await this.prisma.$transaction(
          (tx) => this.sendInTx(tx, auth, input, key!), // run() rejects a missing key first
        );
        await this.sms.enqueueAfterCommit(smsIds);
        return this.get(id);
      },
    );
  }

  private async sendInTx(
    tx: Tx,
    auth: AuthContext,
    input: SendInput,
    key: string,
  ): Promise<{ id: string; smsIds: string[] }> {
    // One announcement at a time, so the duplicate check below cannot race.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('announcements', 0))`;
    const message = toGsmSafe(input.message);
    const phones = await this.recipients(tx, input.audience);
    if (phones.length === 0) {
      throw new AppException(
        409,
        ErrorCode.NO_RECIPIENTS,
        'No parent has a valid phone number in the current session, so there is no one to text.',
      );
    }
    if (phones.length !== input.confirmRecipients) {
      throw new AppException(
        409,
        ErrorCode.RECIPIENTS_CHANGED,
        `The number of parents changed from ${input.confirmRecipients} to ${phones.length}. Check the preview and send again.`,
      );
    }
    if (!input.allowRepeat) {
      const since = new Date(Date.now() - ANNOUNCEMENT_REPEAT_WINDOW_MINUTES * 60 * 1000);
      const repeat = await tx.announcement.findFirst({
        where: { message, createdAt: { gte: since } },
        select: { id: true },
      });
      if (repeat) {
        throw new AppException(
          409,
          ErrorCode.DUPLICATE_ANNOUNCEMENT,
          `This message was sent in the last ${ANNOUNCEMENT_REPEAT_WINDOW_MINUTES} minutes. Send it again only if you mean to.`,
        );
      }
    }
    const segments = countSegments(message).segments;
    const announcement = await tx.announcement.create({
      data: {
        message,
        audience: input.audience,
        segments,
        recipientCount: phones.length,
        createdById: auth.userId,
        // Unique per user, as the idempotency claim is.
        idempotencyKey: `${auth.userId}:${key}`,
      },
      select: { id: true },
    });
    const smsIds = await this.sms.createOutboxRows(
      tx,
      phones.map((phone) => ({
        kind: 'ANNOUNCEMENT' as const,
        sourceId: announcement.id,
        enrollmentId: null,
        dedupeKey: `announcement:${announcement.id}:${phone}`,
        phone,
        message,
      })),
    );
    await this.audit.record(tx, {
      actor: actorOf(auth),
      action: AuditAction.ANNOUNCEMENT_SENT,
      entityType: AuditEntity.ANNOUNCEMENT,
      entityId: announcement.id,
      meta: { audience: input.audience, recipients: phones.length, segments },
    });
    return { id: announcement.id, smsIds };
  }

  async list(query: AnnouncementListQuery): Promise<AnnouncementList> {
    const [rows, total] = await Promise.all([
      this.prisma.announcement.findMany({
        select: ANNOUNCEMENT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.announcement.count(),
    ]);
    const counts = await this.sms.summaries(
      'ANNOUNCEMENT',
      rows.map((r) => r.id),
    );
    return {
      items: rows.map((row) => toItem(row, counts.get(row.id) ?? emptyStatusCounts())),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string): Promise<AnnouncementItem> {
    const row = await this.prisma.announcement.findUnique({
      where: { id },
      select: ANNOUNCEMENT_SELECT,
    });
    if (!row) throw notFound();
    const sms = await this.sms.summary({ kind: 'ANNOUNCEMENT', sourceId: id });
    return toItem(row, sms);
  }
}
