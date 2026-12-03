import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { RedisService } from '../infra/redis/redis.service';
import { WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_TTL_SECONDS } from '../infra/queue/queue-names';

const BEAT_INTERVAL_MS = 20_000;

/** Refreshes `worker:heartbeat` (TTL 60 s); the API health check reports the worker down without it. */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(HeartbeatService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly redis: RedisService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.beat();
    this.timer = setInterval(() => void this.beat(), BEAT_INTERVAL_MS);
  }

  async beat(): Promise<void> {
    try {
      const value = JSON.stringify({ at: new Date().toISOString(), pid: process.pid });
      await this.redis.client.set(WORKER_HEARTBEAT_KEY, value, 'EX', WORKER_HEARTBEAT_TTL_SECONDS);
      this.logger.debug('Heartbeat');
    } catch (error) {
      this.logger.error({ err: error }, 'Heartbeat failed');
    }
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    try {
      await this.redis.client.del(WORKER_HEARTBEAT_KEY);
    } catch {
      // Redis may already be gone during shutdown; the key expires on its own.
    }
  }
}
