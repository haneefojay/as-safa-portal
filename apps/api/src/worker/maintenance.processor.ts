import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import { IdempotencyService } from '../infra/idempotency/idempotency.service';
import { PrismaService } from '../infra/prisma/prisma.service';
import { JobQueue } from '../infra/queue/job-queue.service';
import { RedisService } from '../infra/redis/redis.service';
import { expireImportBatches } from '../modules/imports/import-expiry';

export const MAINTENANCE_JOBS = {
  IMPORTS_EXPIRE: 'imports.expire',
} as const;

/** Repeating maintenance jobs: name → cron pattern (server time is UTC). */
const SCHEDULES: Record<string, string> = {
  [MAINTENANCE_JOBS.IMPORTS_EXPIRE]: '0 * * * *',
};

/**
 * The `maintenance` queue's processor. Schedules are upserted on start, so deploying a
 * changed pattern replaces the old one. Jobs only delete expired data, so a repeat is harmless.
 */
@Injectable()
export class MaintenanceProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MaintenanceProcessor.name);
  private worker: Worker | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly queue: JobQueue,
    private readonly idempotency: IdempotencyService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = this.queue.queue('maintenance');
    for (const [name, pattern] of Object.entries(SCHEDULES)) {
      await queue.upsertJobScheduler(name, { pattern }, { name });
    }
    this.worker = new Worker('maintenance', (job) => this.process(job), {
      connection: this.redis.createBullConnection(),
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
      default:
        throw new Error(`Unknown maintenance job: ${job.name}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
