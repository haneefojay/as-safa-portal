/**
 * Test environment. Defaults point at infra/docker-compose.test.yml (ports 55432 and 56379).
 * CI or a developer can override any value with real environment variables.
 */
const defaults: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://asafa:asafa_test_password@127.0.0.1:55432/asafa_test',
  REDIS_URL: 'redis://:asafa_test_password@127.0.0.1:56379/0',
  APP_ORIGIN: 'http://localhost:3000',
  API_PORT: '4000',
  WEB_INTERNAL_URL: 'http://localhost:3000',
  REVALIDATE_SECRET: 'test-revalidate-secret-000000000000000',
  CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  STORAGE_DIR: './tmp/test-storage',
  SMS_PROVIDER: 'fake',
  SMS_SENDER_ID: 'ASAFA',
  SMS_RATE_PER_SECOND: '5',
  SMS_WEBHOOK_SECRET: 'test-sms-webhook-secret',
  ENABLE_API_DOCS: 'false',
  SEED_SUPERADMIN_PASSWORD: 'test-superadmin',
};

for (const [key, value] of Object.entries(defaults)) {
  process.env[key] ??= value;
}
