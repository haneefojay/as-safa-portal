import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import type Redis from 'ioredis';
import { FileStorage } from '../infra/file-storage/file-storage.service';
import { RedisService } from '../infra/redis/redis.service';
import {
  type BulkReportCardsJobData,
  PDF_JOBS,
  printClassReportCards,
} from '../modules/report-cards/bulk-report-cards';
import { ReportCardService } from '../modules/report-cards/report-card.service';
import { SettingsService } from '../modules/settings/settings.service';

/**
 * The `pdf` queue's processor (BE-5.2). Concurrency 1 to protect the small VPS: one class at a
 * time. Cards are re-read when the job runs, so the file reflects the state at print time.
 */
@Injectable()
export class PdfProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PdfProcessor.name);
  private worker: Worker | null = null;
  /** BullMQ does not close a connection it was given; we do, on shutdown. */
  private connection: Redis | null = null;

  constructor(
    private readonly redis: RedisService,
    private readonly reportCards: ReportCardService,
    private readonly settings: SettingsService,
    private readonly storage: FileStorage,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker('pdf', (job) => this.process(job), {
      connection: (this.connection = this.redis.createBullConnection()),
      concurrency: 1,
    });
    this.worker.on('failed', (job, err) =>
      this.logger.error({ err, job: job?.name, jobId: job?.id }, 'PDF job failed'),
    );
  }

  async process(
    job: Pick<Job<BulkReportCardsJobData>, 'id' | 'name' | 'data' | 'updateProgress'>,
  ): Promise<{ count: number; key: string }> {
    switch (job.name) {
      case PDF_JOBS.BULK_REPORT_CARDS: {
        if (!job.id) throw new Error('PDF job without an id');
        const started = performance.now();
        const result = await printClassReportCards(
          { reportCards: this.reportCards, settings: this.settings, storage: this.storage },
          job.id,
          job.data,
          (progress) => job.updateProgress({ ...progress }),
        );
        this.logger.log(
          { jobId: job.id, count: result.count, ms: Math.round(performance.now() - started) },
          'report-cards.bulk done',
        );
        return result;
      }
      default:
        throw new Error(`Unknown PDF job: ${job.name}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    if (this.connection && this.connection.status !== 'end') await this.connection.quit();
  }
}
