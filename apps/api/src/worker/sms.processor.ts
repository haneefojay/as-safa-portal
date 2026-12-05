import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
import type Redis from 'ioredis';
import { EnvService } from '../config/env.service';
import { RedisService } from '../infra/redis/redis.service';
import { SmsSendService, type SmsSendOutcome } from '../modules/sms/sms-send.service';
import { SMS_JOBS, type SmsSendJobData } from '../modules/sms/sms.service';

/**
 * The `sms` queue's processor (ADR-0013): concurrency 1, at most `SMS_RATE_PER_SECOND` sends a
 * second. Retries come from the job options (5 attempts, exponential backoff from 30 s).
 */
@Injectable()
export class SmsProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SmsProcessor.name);
  private worker: Worker | null = null;
  /** BullMQ does not close a connection it was given; we do, on shutdown. */
  private connection: Redis | null = null;

  constructor(
    private readonly redis: RedisService,
    private readonly env: EnvService,
    private readonly sender: SmsSendService,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker('sms', (job) => this.process(job), {
      connection: (this.connection = this.redis.createBullConnection()),
      concurrency: 1,
      limiter: { max: this.env.get('SMS_RATE_PER_SECOND'), duration: 1000 },
    });
    this.worker.on('failed', (job, err) =>
      this.logger.warn({ err: err.message, jobId: job?.id }, 'SMS job attempt failed'),
    );
  }

  process(
    job: Pick<Job<SmsSendJobData>, 'name' | 'data' | 'attemptsMade' | 'opts'>,
  ): Promise<SmsSendOutcome> {
    switch (job.name) {
      case SMS_JOBS.SEND:
        return this.sender.send(job.data.smsLogId, job.attemptsMade, job.opts.attempts ?? 1);
      default:
        throw new Error(`Unknown SMS job: ${job.name}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    if (this.connection && this.connection.status !== 'end') await this.connection.quit();
  }
}
