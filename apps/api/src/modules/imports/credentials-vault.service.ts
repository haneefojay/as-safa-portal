import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { IMPORT_CREDENTIALS_TTL_SECONDS } from '@asafa/shared';
import { EnvService } from '../../config/env.service';
import { RedisService } from '../../infra/redis/redis.service';
import { type IssuedCredential } from './import.types';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const credentialsKey = (batchId: string) => `import-creds:${batchId}`;

/** AES-256-GCM: base64(iv | tag | ciphertext). The batch id is bound as associated data. */
export function encryptCredentials(
  key: Buffer,
  batchId: string,
  credentials: IssuedCredential[],
): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(batchId));
  const body = Buffer.concat([cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** Throws if the value was changed or belongs to another batch. */
export function decryptCredentials(
  key: Buffer,
  batchId: string,
  value: string,
): IssuedCredential[] {
  const raw = Buffer.from(value, 'base64');
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const body = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(Buffer.from(batchId));
  decipher.setAuthTag(tag);
  const text = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
  return JSON.parse(text) as IssuedCredential[];
}

/**
 * One-time credential sheets (Q21, BE-3.3). Generated passwords exist only here, encrypted,
 * for at most an hour; `take` reads and deletes them in one step, so they download once.
 */
@Injectable()
export class CredentialsVault {
  private readonly key: Buffer;

  constructor(
    env: EnvService,
    private readonly redis: RedisService,
  ) {
    this.key = Buffer.from(env.get('CREDENTIALS_ENCRYPTION_KEY'), 'base64');
  }

  /**
   * Stores `credentials`, adding to any already stored for the batch (a commit that failed
   * part-way and is retried keeps the logins it had created). The TTL restarts.
   */
  async put(batchId: string, credentials: IssuedCredential[]): Promise<void> {
    if (credentials.length === 0) return;
    const redisKey = credentialsKey(batchId);
    const existing = await this.redis.client.get(redisKey);
    const all = existing
      ? [...decryptCredentials(this.key, batchId, existing), ...credentials]
      : credentials;
    await this.redis.client.set(
      redisKey,
      encryptCredentials(this.key, batchId, all),
      'EX',
      IMPORT_CREDENTIALS_TTL_SECONDS,
    );
  }

  /**
   * Reads and deletes atomically (GETDEL). Returns the remaining TTL so `restore` can put the
   * value back if building the download fails before anything reaches the Admin.
   */
  async take(
    batchId: string,
  ): Promise<{ credentials: IssuedCredential[]; restore: () => Promise<void> } | null> {
    const redisKey = credentialsKey(batchId);
    const result = await this.redis.client.multi().pttl(redisKey).getdel(redisKey).exec();
    const ttl = result?.[0]?.[1];
    const value = result?.[1]?.[1];
    if (typeof value !== 'string') return null;
    return {
      credentials: decryptCredentials(this.key, batchId, value),
      restore: async () => {
        const ms = typeof ttl === 'number' && ttl > 0 ? ttl : 60_000;
        await this.redis.client.set(redisKey, value, 'PX', ms, 'NX');
      },
    };
  }
}
