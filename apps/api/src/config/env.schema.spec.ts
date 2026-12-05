import { parseEnv } from './env.schema';

const valid = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://:p@localhost:6379/0',
  APP_ORIGIN: 'http://localhost:3000',
  WEB_INTERNAL_URL: 'http://localhost:3000',
  REVALIDATE_SECRET: 'x'.repeat(32),
  CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  STORAGE_DIR: './storage',
  SMS_PROVIDER: 'fake',
  SMS_SENDER_ID: 'ASAFA',
  SMS_RATE_PER_SECOND: '5',
  SMS_WEBHOOK_SECRET: 'y'.repeat(16),
};

describe('parseEnv', () => {
  it('parses a valid environment and applies defaults', () => {
    const env = parseEnv(valid);
    expect(env.API_PORT).toBe(4000);
    expect(env.SMS_RATE_PER_SECOND).toBe(5);
    expect(env.ENABLE_API_DOCS).toBe(false);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('reads ENABLE_API_DOCS=true', () => {
    expect(parseEnv({ ...valid, ENABLE_API_DOCS: 'true' }).ENABLE_API_DOCS).toBe(true);
  });

  it('names each missing variable without printing values', () => {
    const { DATABASE_URL: _db, ...missing } = valid;
    expect(() => parseEnv({ ...missing, REVALIDATE_SECRET: 'short-secret' })).toThrow(
      /DATABASE_URL[\s\S]*REVALIDATE_SECRET/,
    );
    try {
      parseEnv({ ...missing, REVALIDATE_SECRET: 'short-secret' });
    } catch (error) {
      expect(String(error)).not.toContain('short-secret');
    }
  });

  it('rejects an encryption key that is not 32 bytes', () => {
    const key = Buffer.alloc(16, 1).toString('base64');
    expect(() => parseEnv({ ...valid, CREDENTIALS_ENCRYPTION_KEY: key })).toThrow(
      /CREDENTIALS_ENCRYPTION_KEY/,
    );
  });

  it('refuses the placeholder key in production', () => {
    const placeholder = Buffer.alloc(32, 0).toString('base64');
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', CREDENTIALS_ENCRYPTION_KEY: placeholder }),
    ).toThrow(/placeholder key/);
    expect(() => parseEnv({ ...valid, CREDENTIALS_ENCRYPTION_KEY: placeholder })).not.toThrow();
  });

  it('rejects a sender ID longer than 11 characters', () => {
    expect(() => parseEnv({ ...valid, SMS_SENDER_ID: 'ASSAFAACADEMY' })).toThrow(/SMS_SENDER_ID/);
  });

  it('allows the Fake provider outbox file outside production only', () => {
    expect(parseEnv({ ...valid, FAKE_SMS_OUTBOX_FILE: '/tmp/outbox.jsonl' })).toMatchObject({
      FAKE_SMS_OUTBOX_FILE: '/tmp/outbox.jsonl',
    });
    expect(parseEnv(valid).FAKE_SMS_OUTBOX_FILE).toBeUndefined();
    expect(() =>
      parseEnv({
        ...valid,
        NODE_ENV: 'production',
        CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
        FAKE_SMS_OUTBOX_FILE: '/tmp/outbox.jsonl',
      }),
    ).toThrow(/FAKE_SMS_OUTBOX_FILE: Cannot be set in production/);
  });
});
