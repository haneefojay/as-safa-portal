import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { isRole, type Role } from '@asafa/shared';
import { RedisService } from '../../infra/redis/redis.service';
import { ABSOLUTE_LIFETIME_SECONDS, sessionTtlSeconds, shouldTouch } from './session-ttl';

export const SESSION_COOKIE = 'asafa_sid';

export interface SessionData {
  userId: string;
  role: Role;
  mustChangePassword: boolean;
  createdAt: number;
  lastSeenAt: number;
  ip: string | null;
  userAgent: string | null;
}

export interface LoadedSession extends SessionData {
  hash: string;
}

export function hashSessionId(sid: string): string {
  return createHash('sha256').update(sid).digest('hex');
}

const sessionKey = (hash: string) => `sess:${hash}`;
const userSessionsKey = (userId: string) => `user-sessions:${userId}`;

/**
 * Server-side sessions in Redis (ADR-0005). Redis holds `sess:<sha256(sid)>`, never the raw
 * ID, plus a per-user set so revoking a user deletes every session at once.
 */
@Injectable()
export class SessionService {
  constructor(private readonly redis: RedisService) {}

  /** Returns the raw session ID for the cookie. It is not stored anywhere. */
  async create(
    user: { id: string; role: Role; mustChangePassword: boolean },
    meta: { ip?: string; userAgent?: string },
  ): Promise<string> {
    const sid = randomBytes(32).toString('base64url');
    const hash = hashSessionId(sid);
    const now = Date.now();
    const data: SessionData = {
      userId: user.id,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      createdAt: now,
      lastSeenAt: now,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 200) ?? null,
    };
    await this.redis.client
      .multi()
      .set(sessionKey(hash), JSON.stringify(data), 'EX', sessionTtlSeconds(data.role, now, now))
      .sadd(userSessionsKey(user.id), hash)
      .expire(userSessionsKey(user.id), ABSOLUTE_LIFETIME_SECONDS)
      .exec();
    return sid;
  }

  async get(sid: string): Promise<LoadedSession | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(sid)) return null;
    const hash = hashSessionId(sid);
    const raw = await this.redis.client.get(sessionKey(hash));
    if (!raw) return null;
    const data = parseSession(raw);
    if (!data) return null;
    if (sessionTtlSeconds(data.role, data.createdAt, Date.now()) <= 0) {
      await this.destroyHash(hash, data.userId);
      return null;
    }
    return { ...data, hash };
  }

  /** Sliding refresh, at most once a minute. */
  async touch(session: LoadedSession): Promise<void> {
    const now = Date.now();
    if (!shouldTouch(session.lastSeenAt, now)) return;
    const ttl = sessionTtlSeconds(session.role, session.createdAt, now);
    if (ttl <= 0) return;
    const { hash, ...data } = session;
    // XX: never resurrect a session destroyed by a concurrent revoke.
    await this.redis.client.set(
      sessionKey(hash),
      JSON.stringify({ ...data, lastSeenAt: now }),
      'EX',
      ttl,
      'XX',
    );
  }

  async destroy(sid: string): Promise<void> {
    const session = await this.get(sid);
    if (session) await this.destroyHash(session.hash, session.userId);
  }

  /** Revocation, password change and reset: every device is logged out. */
  async destroyAllForUser(userId: string): Promise<void> {
    const hashes = await this.redis.client.smembers(userSessionsKey(userId));
    const multi = this.redis.client.multi();
    for (const hash of hashes) multi.del(sessionKey(hash));
    multi.del(userSessionsKey(userId));
    await multi.exec();
  }

  private async destroyHash(hash: string, userId: string): Promise<void> {
    await this.redis.client
      .multi()
      .del(sessionKey(hash))
      .srem(userSessionsKey(userId), hash)
      .exec();
  }
}

function parseSession(raw: string): SessionData | null {
  try {
    const value = JSON.parse(raw) as Partial<SessionData>;
    if (
      typeof value.userId !== 'string' ||
      !isRole(value.role) ||
      typeof value.mustChangePassword !== 'boolean' ||
      typeof value.createdAt !== 'number' ||
      typeof value.lastSeenAt !== 'number'
    ) {
      return null;
    }
    return value as SessionData;
  } catch {
    return null;
  }
}
