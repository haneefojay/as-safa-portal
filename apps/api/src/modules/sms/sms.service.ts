import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  countSegments,
  ErrorCode,
  MASKED_TOKEN,
  maskPhone,
  PARENT_LINK_PATH,
  PARENT_TOKEN_LENGTH,
  type SmsKind,
  type SmsLogItem,
  type SmsLogList,
  type SmsLogQuery,
  type SmsLogSummaryQuery,
  type SmsStatusCounts,
  type SmsStatus,
  toSkipTake,
} from '@asafa/shared';
import { type Prisma, type SmsLog } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { JobQueue } from '../../infra/queue/job-queue.service';
import { notFound } from '../auth/policy.service';

type Db = PrismaService | Tx;

export const SMS_JOBS = { SEND: 'sms.send' } as const;

export interface SmsSendJobData {
  smsLogId: string;
}

/** ADR-0013: 5 attempts, exponential backoff from 30 s (30 s, 1, 2, 4 min). */
export const SMS_JOB_ATTEMPTS = 5;
export const SMS_JOB_BACKOFF_MS = 30_000;

/** Recovery (ADR-0013): rows left PENDING this long, or QUEUED this long, are queued again. */
export const SMS_STUCK_PENDING_MS = 2 * 60 * 1000;
export const SMS_STUCK_QUEUED_MS = 15 * 60 * 1000;

export interface OutboxRow {
  kind: SmsKind;
  sourceId: string;
  enrollmentId?: string | null;
  dedupeKey: string;
  /** E.164 */
  phone: string;
  /** Already GSM-safe. */
  message: string;
}

const TOKEN_IN_LINK = new RegExp(`${PARENT_LINK_PATH}[0-9A-Za-z]{${PARENT_TOKEN_LENGTH}}`, 'g');

/** A results text with its parent token replaced (Admin views never show the token). */
export function maskSmsMessage(kind: SmsKind, message: string): string {
  return kind === 'RESULTS_LINK'
    ? message.replace(TOKEN_IN_LINK, `${PARENT_LINK_PATH}${MASKED_TOKEN}`)
    : message;
}

const iso = (date: Date | null) => (date ? date.toISOString() : null);

export const SMS_LOG_INCLUDE = {
  enrollment: { select: { student: { select: { firstName: true, lastName: true } } } },
} as const;

type LogRow = Prisma.SmsLogGetPayload<{ include: typeof SMS_LOG_INCLUDE }>;

/** Class and term of a results text's publication, from `publicationsOf`. */
type PublicationRef = { classId: string; termId: string };

export function toSmsLogItem(
  row: LogRow,
  publication: PublicationRef | undefined = undefined,
): SmsLogItem {
  const student = row.enrollment?.student;
  return {
    id: row.id,
    kind: row.kind,
    sourceId: row.sourceId,
    studentName: student ? `${student.lastName} ${student.firstName}` : null,
    enrollmentId: row.enrollmentId,
    classId: publication?.classId ?? null,
    termId: publication?.termId ?? null,
    phone: maskPhone(row.phone),
    message: maskSmsMessage(row.kind, row.message),
    segments: row.segments,
    status: row.status,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    queuedAt: iso(row.queuedAt),
    sentAt: iso(row.sentAt),
    deliveredAt: iso(row.deliveredAt),
    failedAt: iso(row.failedAt),
  };
}

export function emptyStatusCounts(): SmsStatusCounts {
  return { pending: 0, queued: 0, sent: 0, delivered: 0, failed: 0, undeliverable: 0, total: 0 };
}

export function toStatusCounts(
  groups: { status: SmsStatus; _count: { _all: number } }[],
): SmsStatusCounts {
  const counts = emptyStatusCounts();
  for (const group of groups) {
    const n = group._count._all;
    counts[group.status.toLowerCase() as Exclude<keyof SmsStatusCounts, 'total'>] += n;
    counts.total += n;
  }
  return counts;
}

/**
 * The SMS outbox (ADR-0013). Rows are written inside the business transaction
 * (`createOutboxRows`); after commit the caller enqueues them. One BullMQ job per row with
 * `jobId = row id`, so a repeated enqueue is ignored, and the worker re-reads the row before
 * sending.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueue,
  ) {}

  /**
   * Write PENDING rows in the caller's transaction. A row whose `dedupeKey` already exists is
   * skipped (never sent twice). Returns the ids of the rows for these keys that are still
   * PENDING, to enqueue after commit.
   */
  async createOutboxRows(tx: Tx, rows: OutboxRow[]): Promise<string[]> {
    if (rows.length === 0) return [];
    await tx.smsLog.createMany({
      data: rows.map((row) => ({
        id: randomUUID(),
        kind: row.kind,
        sourceId: row.sourceId,
        enrollmentId: row.enrollmentId ?? null,
        dedupeKey: row.dedupeKey,
        phone: row.phone,
        message: row.message,
        segments: countSegments(row.message).segments,
      })),
      skipDuplicates: true,
    });
    const written = await tx.smsLog.findMany({
      where: { dedupeKey: { in: rows.map((r) => r.dedupeKey) }, status: 'PENDING' },
      select: { id: true },
    });
    return written.map((r) => r.id);
  }

  /**
   * Queue rows written by `createOutboxRows`, after the transaction committed. A failure here is
   * logged, not thrown: the business action has happened, and recovery queues the rows later.
   */
  async enqueueAfterCommit(ids: string[]): Promise<void> {
    try {
      await this.enqueue(ids);
    } catch (err) {
      this.logger.error({ err, count: ids.length }, 'Could not queue SMS; recovery will retry');
    }
  }

  /** Add one job per row (`jobId` = row id), then mark PENDING rows QUEUED. */
  async enqueue(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const queue = this.queue.queue('sms');
    await queue.addBulk(
      ids.map((id) => ({
        name: SMS_JOBS.SEND,
        data: { smsLogId: id } satisfies SmsSendJobData,
        opts: {
          jobId: id,
          attempts: SMS_JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: SMS_JOB_BACKOFF_MS },
        },
      })),
    );
    await this.prisma.smsLog.updateMany({
      where: { id: { in: ids }, status: 'PENDING' },
      data: { status: 'QUEUED', queuedAt: new Date() },
    });
  }

  /**
   * Queue rows again (retry, recovery). A job that is still waiting, delayed or running is left
   * alone, so nothing is sent twice; a finished job keeps its id in Redis and would make a new
   * add a no-op, so it is removed first. Returns the ids queued.
   */
  async requeue(ids: string[]): Promise<string[]> {
    const queue = this.queue.queue('sms');
    const ready: string[] = [];
    for (const id of ids) {
      const job = await queue.getJob(id);
      if (job) {
        const state = await job.getState();
        if (state === 'completed' || state === 'failed' || state === 'unknown') {
          await job.remove();
        } else {
          continue;
        }
      }
      ready.push(id);
    }
    if (ready.length === 0) return [];
    await this.enqueue(ready);
    // QUEUED rows found stuck by recovery: restart their clock.
    await this.prisma.smsLog.updateMany({
      where: { id: { in: ready }, status: 'QUEUED' },
      data: { queuedAt: new Date() },
    });
    return ready;
  }

  /**
   * Recovery job (every 5 min): rows PENDING for over 2 minutes (enqueue failed after commit) or
   * QUEUED for over 15 minutes (job lost, e.g. Redis restarted).
   */
  async recoverStuck(now = new Date()): Promise<{ checked: number; requeued: number }> {
    const rows = await this.prisma.smsLog.findMany({
      where: {
        OR: [
          {
            status: 'PENDING',
            createdAt: { lt: new Date(now.getTime() - SMS_STUCK_PENDING_MS) },
          },
          {
            status: 'QUEUED',
            queuedAt: { lt: new Date(now.getTime() - SMS_STUCK_QUEUED_MS) },
          },
        ],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 5000,
    });
    const requeued = await this.requeue(rows.map((r) => r.id));
    return { checked: rows.length, requeued: requeued.length };
  }

  async list(query: SmsLogQuery): Promise<SmsLogList> {
    const where: Prisma.SmsLogWhereInput = {
      kind: query.kind,
      sourceId: query.sourceId,
      status: query.status,
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lt: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.smsLog.findMany({
        where,
        include: SMS_LOG_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.smsLog.count({ where }),
    ]);
    const publications = await this.publicationsOf(this.prisma, rows);
    return {
      items: rows.map((row) => toSmsLogItem(row, publications.get(row.sourceId))),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async summary(query: SmsLogSummaryQuery, db: Db = this.prisma): Promise<SmsStatusCounts> {
    const groups = await db.smsLog.groupBy({
      by: ['status'],
      where: { kind: query.kind, sourceId: query.sourceId },
      _count: { _all: true },
    });
    return toStatusCounts(groups);
  }

  /** Counts per source for many sources at once (announcement history). */
  async summaries(kind: SmsKind, sourceIds: string[]): Promise<Map<string, SmsStatusCounts>> {
    const result = new Map(sourceIds.map((id) => [id, emptyStatusCounts()]));
    if (sourceIds.length === 0) return result;
    const groups = await this.prisma.smsLog.groupBy({
      by: ['sourceId', 'status'],
      where: { kind, sourceId: { in: sourceIds } },
      _count: { _all: true },
    });
    for (const group of groups) {
      const counts = result.get(group.sourceId);
      if (!counts) continue;
      counts[group.status.toLowerCase() as Exclude<keyof SmsStatusCounts, 'total'>] +=
        group._count._all;
      counts.total += group._count._all;
    }
    return result;
  }

  /** One row as the Admin SMS log shows it. */
  async item(id: string, db: Db = this.prisma): Promise<SmsLogItem> {
    const row = await db.smsLog.findUniqueOrThrow({ where: { id }, include: SMS_LOG_INCLUDE });
    const publications = await this.publicationsOf(db, [row]);
    return toSmsLogItem(row, publications.get(row.sourceId));
  }

  /** Class and term of the publications behind results texts (`sourceId`), in one query. */
  private async publicationsOf(
    db: Db,
    rows: { kind: SmsKind; sourceId: string }[],
  ): Promise<Map<string, PublicationRef>> {
    const ids = [...new Set(rows.filter((r) => r.kind === 'RESULTS_LINK').map((r) => r.sourceId))];
    if (ids.length === 0) return new Map();
    const publications = await db.resultPublication.findMany({
      where: { id: { in: ids } },
      select: { id: true, classId: true, termId: true },
    });
    return new Map(publications.map((p) => [p.id, { classId: p.classId, termId: p.termId }]));
  }

  /**
   * Re-queue one FAILED text. UNDELIVERABLE means the number itself was refused: correct it,
   * then resend the results link (new token, current number), so it is not retried here.
   */
  /** `assertKind` lets the caller refuse a kind (announcements are Super Admin only, Q11). */
  async retry(id: string, assertKind?: (kind: SmsKind) => void): Promise<SmsLogItem> {
    const row = await this.prisma.smsLog.findUnique({ where: { id } });
    if (!row) throw notFound();
    assertKind?.(row.kind);
    if (row.status !== 'FAILED') throw notRetryable(row);
    await this.markForRetry([id]);
    await this.requeue([id]);
    return this.item(id);
  }

  /** Re-queue every FAILED text of one publish or announcement. */
  async retryFailed(kind: SmsKind, sourceId: string): Promise<number> {
    const rows = await this.prisma.smsLog.findMany({
      where: { kind, sourceId, status: 'FAILED' },
      select: { id: true },
    });
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return 0;
    await this.markForRetry(ids);
    return (await this.requeue(ids)).length;
  }

  private async markForRetry(ids: string[]): Promise<void> {
    await this.prisma.smsLog.updateMany({
      where: { id: { in: ids }, status: 'FAILED' },
      data: { status: 'PENDING', failedAt: null },
    });
  }
}

function notRetryable(row: SmsLog): AppException {
  const message =
    row.status === 'UNDELIVERABLE'
      ? row.kind === 'RESULTS_LINK'
        ? "This number was refused. Correct the parent's phone number, then resend the results link."
        : 'This number was refused, so the text cannot be retried.'
      : 'Only failed texts can be retried.';
  return new AppException(409, ErrorCode.SMS_NOT_RETRYABLE, message);
}
