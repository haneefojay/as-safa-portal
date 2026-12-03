import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { type Job, type JobsOptions, Queue } from 'bullmq';
import type Redis from 'ioredis';
import { RedisService } from '../redis/redis.service';
import { DEFAULT_JOB_OPTIONS, QUEUE_NAMES, type QueueName } from './queue-names';

/**
 * The only place that creates BullMQ queues. Feature code calls `add()`; never `new Queue()`.
 * Processors live in the worker and re-check state before side effects.
 */
@Injectable()
export class JobQueue implements OnModuleInit, OnModuleDestroy {
  private connection: Redis | null = null;
  private readonly queues = new Map<QueueName, Queue>();

  constructor(private readonly redis: RedisService) {}

  onModuleInit(): void {
    this.connection = this.redis.createBullConnection();
    for (const name of QUEUE_NAMES) {
      this.queues.set(
        name,
        new Queue(name, { connection: this.connection, defaultJobOptions: DEFAULT_JOB_OPTIONS }),
      );
    }
  }

  /**
   * Pass `opts.jobId` for idempotent jobs: BullMQ ignores a second job with the same ID.
   */
  async add<T extends object>(
    queue: QueueName,
    name: string,
    data: T,
    opts?: JobsOptions,
  ): Promise<Job<T>> {
    return (await this.queue(queue).add(name, data, opts)) as Job<T>;
  }

  queue(name: QueueName): Queue {
    const queue = this.queues.get(name);
    if (!queue) throw new Error(`Queue ${name} is not initialised`);
    return queue;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    if (this.connection && this.connection.status !== 'end') await this.connection.quit();
  }
}
