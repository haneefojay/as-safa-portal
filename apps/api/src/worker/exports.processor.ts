import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import type Redis from 'ioredis';
import { FileStorage } from '../infra/file-storage/file-storage.service';
import { PrismaService } from '../infra/prisma/prisma.service';
import { RedisService } from '../infra/redis/redis.service';
import {
  buildFullExport,
  EXPORT_JOBS,
  type FullExportJobData,
} from '../modules/exports/full-export';
import { GradeBandsService } from '../modules/settings/grade-bands.service';
import { SettingsService } from '../modules/settings/settings.service';

/**
 * The `exports` queue's processor (BE-9.3). Concurrency 1: one export at a time on the small
 * VPS. Data is read when the job runs, so the file reflects that moment.
 */
@Injectable()
export class ExportsProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ExportsProcessor.name);
  private worker: Worker | null = null;
  private connection: Redis | null = null;

  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly settings: SettingsService,
    private readonly gradeBands: GradeBandsService,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker('exports', (job) => this.process(job), {
      connection: (this.connection = this.redis.createBullConnection()),
      concurrency: 1,
    });
    this.worker.on('failed', (job, err) =>
      this.logger.error({ err, job: job?.name, jobId: job?.id }, 'Export job failed'),
    );
  }

  async process(
    job: Pick<Job<FullExportJobData>, 'id' | 'name' | 'data' | 'updateProgress'>,
  ): Promise<{ key: string; files: number }> {
    switch (job.name) {
      case EXPORT_JOBS.FULL: {
        if (!job.id) throw new Error('Export job without an id');
        const started = performance.now();
        const [settings, bands] = await Promise.all([
          this.settings.getAll(),
          this.gradeBands.allLevels(),
        ]);
        const result = await buildFullExport(
          { prisma: this.prisma, storage: this.storage, bands },
          job.id,
          settings['school.name'],
          new Date(),
          (progress) => job.updateProgress({ ...progress }),
        );
        this.logger.log(
          {
            jobId: job.id,
            files: result.files.length,
            ms: Math.round(performance.now() - started),
          },
          'exports.full done',
        );
        return { key: result.key, files: result.files.length };
      }
      default:
        throw new Error(`Unknown export job: ${job.name}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    if (this.connection && this.connection.status !== 'end') await this.connection.quit();
  }
}
