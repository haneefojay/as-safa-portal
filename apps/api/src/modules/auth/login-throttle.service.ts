import { Injectable } from '@nestjs/common';
import { RedisService } from '../../infra/redis/redis.service';

/** ADR-0005 limits. */
export const MAX_FAILURES_PER_LOGIN_ID = 5;
export const LOCKOUT_SECONDS = 15 * 60;
export const FAILURE_WINDOW_SECONDS = 15 * 60;
export const MAX_ATTEMPTS_PER_IP = 30;
export const IP_WINDOW_SECONDS = 15 * 60;

const failKey = (loginId: string) => `login-fail:${loginId}`;
const lockKey = (loginId: string) => `login-lock:${loginId}`;
const ipKey = (ip: string) => `login-ip:${ip}`;

/** Redis counters for login rate limiting and temporary lockout. */
@Injectable()
export class LoginThrottleService {
  constructor(private readonly redis: RedisService) {}

  /** Counts this attempt for the IP; false once the IP is over its limit. */
  async registerIpAttempt(ip: string): Promise<boolean> {
    const [[, count]] = (await this.redis.client
      .multi()
      .incr(ipKey(ip))
      .expire(ipKey(ip), IP_WINDOW_SECONDS, 'NX')
      .exec()) as [[null, number], [null, number]];
    return count <= MAX_ATTEMPTS_PER_IP;
  }

  async isLocked(loginId: string): Promise<boolean> {
    return (await this.redis.client.exists(lockKey(loginId))) === 1;
  }

  /** The 5th failure in 15 minutes locks the Login ID for 15 minutes. */
  async registerFailure(loginId: string): Promise<void> {
    const [[, count]] = (await this.redis.client
      .multi()
      .incr(failKey(loginId))
      .expire(failKey(loginId), FAILURE_WINDOW_SECONDS, 'NX')
      .exec()) as [[null, number], [null, number]];
    if (count >= MAX_FAILURES_PER_LOGIN_ID) {
      await this.redis.client
        .multi()
        .set(lockKey(loginId), '1', 'EX', LOCKOUT_SECONDS)
        .del(failKey(loginId))
        .exec();
    }
  }

  async clearFailures(loginId: string): Promise<void> {
    await this.redis.client.del(failKey(loginId));
  }

  /** Admin action (audited by the caller). Returns whether a lock or failures existed. */
  async clearLockout(loginId: string): Promise<boolean> {
    const removed = await this.redis.client.del(lockKey(loginId), failKey(loginId));
    return removed > 0;
  }
}
