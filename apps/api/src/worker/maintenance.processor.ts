import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import type Redis from 'ioredis';
import { FileStorage } from '../infra/file-storage/file-storage.service';
import { IdempotencyService } from '../infra/idempotency/idempotency.service';
import { PrismaService } from '../infra/prisma/prisma.service';
import { JobQueue } from '../infra/queue/job-queue.service';
import { RedisService } from '../infra/redis/redis.service';
import { expireEnquiries } from '../modules/enquiries/enquiry-expiry';
import { expireImportBatches } from '../modules/imports/import-expiry';
import { SmsService } from '../modules/sms/sms.service';
import { expireTmpFiles } from './tmp-expiry';

export const MAINTENANCE_JOBS = {
  IMPORTS_EXPIRE: 'imports.expire',
  TMP_EXPIRE: 'tmp.expire',
  SMS_RECOVER: 'sms.recover',
  ENQUIRIES_EXPIRE: 'enquiries.expire',
} as const;

/** Repeating maintenance jobs: name → cron pattern (server time is UTC). */
const SCHEDULES: Record<string, string> = {
  [MAINTENANCE_JOBS.IMPORTS_EXPIRE]: '0 * * * *',
  [MAINTENANCE_JOBS.TMP_EXPIRE]: '30 * * * *',
  // ADR-0013: re-queue SMS rows stuck PENDING or QUEUED.
  [MAINTENANCE_JOBS.SMS_RECOVER]: '*/5 * * * *',
  // BE-8.2: enquiries are kept 12 months (security doc). Daily, 03:15 Lagos time.
  [MAINTENANCE_JOBS.ENQUIRIES_EXPIRE]: '15 2 * * *',
};

/**
 * The `maintenance` queue's processor. Schedules are upserted on start, so deploying a
 * changed pattern replaces the old one. Jobs only delete expired data or re-queue stuck SMS rows
 * (which the SMS worker re-checks before sending), so a repeat is harmless.
 */
@Injectable()
export class MaintenanceProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MaintenanceProcessor.name);
  private worker: Worker | null = null;
  /** BullMQ does not close a connection it was given; we do, on shutdown. */
  private connection: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly queue: JobQueue,
    private readonly idempotency: IdempotencyService,
    private readonly storage: FileStorage,
    private readonly sms: SmsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = this.queue.queue('maintenance');
    for (const [name, pattern] of Object.entries(SCHEDULES)) {
      await queue.upsertJobScheduler(name, { pattern }, { name });
    }
    this.worker = new Worker('maintenance', (job) => this.process(job), {
      connection: (this.connection = this.redis.createBullConnection()),
      concurrency: 1,
    });
    this.worker.on('failed', (job, err) =>
      this.logger.error({ err, job: job?.name }, 'Maintenance job failed'),
    );
  }

  async process(job: Pick<Job, 'name'>): Promise<Record<string, number>> {
    switch (job.name) {
      case MAINTENANCE_JOBS.IMPORTS_EXPIRE: {
        const imports = await expireImportBatches(this.prisma);
        const idempotencyKeys = await this.idempotency.deleteExpired();
        const result = { ...imports, idempotencyKeys };
        this.logger.log(result, 'imports.expire done');
        return result;
      }
      case MAINTENANCE_JOBS.TMP_EXPIRE: {
        const result = { tmpFiles: await expireTmpFiles(this.storage) };
        this.logger.log(result, 'tmp.expire done');
        return result;
      }
      case MAINTENANCE_JOBS.SMS_RECOVER: {
        const result = await this.sms.recoverStuck();
        if (result.checked > 0) this.logger.log(result, 'sms.recover done');
        return result;
      }
      case MAINTENANCE_JOBS.ENQUIRIES_EXPIRE: {
        const result = await expireEnquiries(this.prisma);
        this.logger.log(result, 'enquiries.expire done');
        return result;
      }
      default:
        throw new Error(`Unknown maintenance job: ${job.name}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    if (this.connection && this.connection.status !== 'end') await this.connection.quit();
  }
}
