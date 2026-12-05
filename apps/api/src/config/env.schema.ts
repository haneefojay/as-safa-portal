import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Dev placeholder from .env.example; refused in production. */
const PLACEHOLDER_KEY = Buffer.alloc(32, 0).toString('base64');

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

/**
 * Every environment variable the API and worker read. The process refuses to start if this
 * does not parse. Each variable is described in .env.example.
 * No session secret: session IDs are opaque random values (ADR-0005).
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'Must be a postgresql:// URL'),
    REDIS_URL: z.string().regex(/^rediss?:\/\//, 'Must be a redis:// URL'),
    APP_ORIGIN: z.url(),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_INTERNAL_URL: z.url(),
    REVALIDATE_SECRET: z.string().min(32),
    CREDENTIALS_ENCRYPTION_KEY: z
      .string()
      .refine(
        (value) =>
          /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, 'base64').length === 32,
        'Must be 32 bytes, base64 encoded',
      ),
    STORAGE_DIR: z.string().min(1),
    SMS_PROVIDER: z.enum(['fake']),
    SMS_SENDER_ID: z.string().min(1).max(11),
    SMS_RATE_PER_SECOND: z.coerce.number().int().min(1).max(100),
    SMS_WEBHOOK_SECRET: z.string().min(16),
    /**
     * Fake provider only, never production: also append each text it sends to this file, one
     * JSON line `{ to, message, at }`, so Playwright can open the link in a results text (FE-6).
     */
    FAKE_SMS_OUTBOX_FILE: z.string().min(1).optional(),
    ENABLE_API_DOCS: booleanString,
    SEED_SUPERADMIN_PASSWORD: z.string().min(8).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.CREDENTIALS_ENCRYPTION_KEY === PLACEHOLDER_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['CREDENTIALS_ENCRYPTION_KEY'],
        message: 'The development placeholder key cannot be used in production',
      });
    }
    if (env.FAKE_SMS_OUTBOX_FILE !== undefined && env.NODE_ENV === 'production') {
      // The file holds parent link tokens in plain text (ADR-0014).
      ctx.addIssue({
        code: 'custom',
        path: ['FAKE_SMS_OUTBOX_FILE'],
        message: 'Cannot be set in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Parses the environment or throws an error that names each bad variable.
 * Values are never included in the message (they may be secrets).
 */
export function parseEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
  );
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}
