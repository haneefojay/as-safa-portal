import { Inject, Injectable, Logger } from '@nestjs/common';
import { maskPhone } from '@asafa/shared';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  SMS_PROVIDER,
  type SmsDeliveryReport,
  type SmsProvider,
  SmsSendError,
} from './providers/sms-provider';

export type SmsSendOutcome = 'SENT' | 'SKIPPED' | 'UNDELIVERABLE' | 'FAILED' | 'RETRY';

/** `lastError` is shown to Admins: keep it short. */
const MAX_ERROR_LENGTH = 200;

function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : 'Unknown provider error';
  return text.slice(0, MAX_ERROR_LENGTH);
}

/**
 * Sends one outbox row (the `sms.send` job, ADR-0013). Re-reads the row and sends only if it is
 * still PENDING or QUEUED, so a duplicate or recovered job never sends twice. A temporary error
 * is thrown back to BullMQ for a retry; after the last attempt the row is FAILED.
 */
@Injectable()
export class SmsSendService {
  private readonly logger = new Logger(SmsSendService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProvider,
  ) {}

  /**
   * @param attempt BullMQ's `attemptsMade` before this run (0 on the first run).
   * @param maxAttempts The job's `attempts`.
   */
  async send(smsLogId: string, attempt: number, maxAttempts: number): Promise<SmsSendOutcome> {
    const row = await this.prisma.smsLog.findUnique({ where: { id: smsLogId } });
    if (!row || (row.status !== 'PENDING' && row.status !== 'QUEUED')) return 'SKIPPED';

    try {
      const result = await this.provider.send(row.phone, row.message, row.id);
      await this.prisma.smsLog.updateMany({
        where: { id: row.id, status: { in: ['PENDING', 'QUEUED'] } },
        data: {
          status: 'SENT',
          attempts: { increment: 1 },
          providerMessageId: result.providerMessageId,
          sentAt: new Date(),
          lastError: null,
        },
      });
      return 'SENT';
    } catch (err) {
      const lastError = errorText(err);
      const log = { smsLogId: row.id, to: maskPhone(row.phone), attempt: attempt + 1, lastError };
      if (err instanceof SmsSendError && err.permanent) {
        await this.prisma.smsLog.update({
          where: { id: row.id },
          data: {
            status: 'UNDELIVERABLE',
            attempts: { increment: 1 },
            failedAt: new Date(),
            lastError,
          },
        });
        this.logger.warn(log, 'SMS undeliverable');
        return 'UNDELIVERABLE';
      }
      const last = attempt + 1 >= maxAttempts;
      await this.prisma.smsLog.update({
        where: { id: row.id },
        data: {
          attempts: { increment: 1 },
          lastError,
          ...(last ? { status: 'FAILED', failedAt: new Date() } : {}),
        },
      });
      if (last) {
        this.logger.error(log, 'SMS failed after the last attempt');
        return 'FAILED';
      }
      this.logger.warn(log, 'SMS send failed; will retry');
      throw err;
    }
  }

  /**
   * Delivery reports (webhook): only a SENT row moves, to DELIVERED or UNDELIVERABLE. A late or
   * repeated report changes nothing. Returns the number of rows updated.
   */
  async applyDeliveryReports(reports: SmsDeliveryReport[]): Promise<number> {
    let updated = 0;
    const now = new Date();
    for (const report of reports) {
      const { count } = await this.prisma.smsLog.updateMany({
        where: { providerMessageId: report.providerMessageId, status: 'SENT' },
        data:
          report.status === 'DELIVERED'
            ? { status: 'DELIVERED', deliveredAt: now }
            : {
                status: 'UNDELIVERABLE',
                failedAt: now,
                lastError: (report.error ?? 'Not delivered').slice(0, MAX_ERROR_LENGTH),
              },
      });
      updated += count;
    }
    return updated;
  }
}
