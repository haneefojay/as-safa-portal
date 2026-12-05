import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@asafa/shared';
import { AppException } from '../../infra/http/app.exception';
import { RedisService } from '../../infra/redis/redis.service';

/**
 * Fixed-window counters in Redis for public routes (ADR-0014): parent results pages per IP,
 * Admission Number tries per link. Same INCR/EXPIRE pattern as the login throttle.
 */
@Injectable()
export class PublicRateLimiter {
  constructor(private readonly redis: RedisService) {}

  /** Counts one request; throws 429 once more than `limit` arrived in the window. */
  async hit(key: string, limit: number, windowSeconds: number): Promise<void> {
    const count = await this.increment(key, windowSeconds);
    if (count > limit) throw tooMany();
  }

  /** Throws 429 if `limit` or more were counted, without counting this one. */
  async assertBelow(key: string, limit: number): Promise<void> {
    const value = await this.redis.client.get(key);
    if (Number(value ?? 0) >= limit) throw tooMany();
  }

  async increment(key: string, windowSeconds: number): Promise<number> {
    const results = await this.redis.client
      .multi()
      .incr(key)
      .expire(key, windowSeconds, 'NX')
      .exec();
    return Number(results?.[0]?.[1] ?? 0);
  }
}

function tooMany(): AppException {
  return new AppException(
    429,
    ErrorCode.RATE_LIMITED,
    'Too many attempts. Please wait a few minutes and try again.',
  );
}
