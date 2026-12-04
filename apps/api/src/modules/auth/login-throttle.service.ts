import { Injectable } from '@nestjs/common';
import { RedisService } from '../../infra/redis/redis.service';

/** ADR-0005 limits. */
export const MAX_FAILURES_PER_LOGIN_ID = 5;
export const LOCKOUT_SECONDS = 15 * 60;
export const FAILURE_WINDOW_SECONDS = 15 * 60;
/** Failed attempts only (ADR-0019): a class logging in together on one school IP never trips it. */
export const MAX_FAILURES_PER_IP = 30;
export const IP_WINDOW_SECONDS = 15 * 60;

const failKey = (loginId: string) => `login-fail:${loginId}`;
const lockKey = (loginId: string) => `login-lock:${loginId}`;
const ipKey = (ip: string) => `login-ip-fail:${ip}`;

/** Redis counters for login rate limiting and temporary lockout. */
@Injectable()
export class LoginThrottleService {
  constructor(private readonly redis: RedisService) {}

  /** True once the IP has 30 failed logins in the current 15-minute window. */
  async isIpBlocked(ip: string): Promise<boolean> {
    const count = Number((await this.redis.client.get(ipKey(ip))) ?? 0);
    return count >= MAX_FAILURES_PER_IP;
  }

  async isLocked(loginId: string): Promise<boolean> {
    return (await this.redis.client.exists(lockKey(loginId))) === 1;
  }

  /**
   * Counts a failure for the IP and the Login ID. The 5th failure in 15 minutes locks the
   * Login ID for 15 minutes.
   */
  async registerFailure(loginId: string, ip: string): Promise<void> {
    const [[, count]] = (await this.redis.client
      .multi()
      .incr(failKey(loginId))
      .expire(failKey(loginId), FAILURE_WINDOW_SECONDS, 'NX')
      .incr(ipKey(ip))
      .expire(ipKey(ip), IP_WINDOW_SECONDS, 'NX')
      .exec()) as [[null, number], ...unknown[]];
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
