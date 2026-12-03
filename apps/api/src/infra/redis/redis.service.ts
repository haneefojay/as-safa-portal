import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import Redis, { type RedisOptions } from 'ioredis';
import { EnvService } from '../../config/env.service';

/** Shared ioredis connection for sessions, rate limits and heartbeats (not BullMQ). */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly client: Redis;

  constructor(private readonly env: EnvService) {
    this.client = new Redis(env.get('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 3 });
  }

  /** A separate connection with the options BullMQ requires. */
  createBullConnection(): Redis {
    const options: RedisOptions = { maxRetriesPerRequest: null, lazyConnect: true };
    return new Redis(this.env.get('REDIS_URL'), options);
  }

  async onModuleInit(): Promise<void> {
    await this.client.connect();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end') await this.client.quit();
  }
}
