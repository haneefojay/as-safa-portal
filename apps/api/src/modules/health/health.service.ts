import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { WORKER_HEARTBEAT_KEY } from '../../infra/queue/queue-names';
import { RedisService } from '../../infra/redis/redis.service';
import { APP_VERSION } from '../../app-version';

export type CheckStatus = 'ok' | 'down';

export interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  db: CheckStatus;
  redis: CheckStatus;
  worker: CheckStatus;
  version: string;
}

const CHECK_TIMEOUT_MS = 2000;

async function check(probe: () => Promise<unknown>): Promise<CheckStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([probe(), timeout]);
    return 'ok';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async report(): Promise<HealthReport> {
    const [db, redis, worker] = await Promise.all([
      check(() => this.prisma.$queryRaw`SELECT 1`),
      check(() => this.redis.client.ping()),
      check(async () => {
        const beat = await this.redis.client.get(WORKER_HEARTBEAT_KEY);
        if (!beat) throw new Error('no heartbeat');
      }),
    ]);
    const status =
      db === 'down' || redis === 'down' ? 'down' : worker === 'down' ? 'degraded' : 'ok';
    return { status, db, redis, worker, version: APP_VERSION };
  }
}
