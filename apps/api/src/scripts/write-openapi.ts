import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';

/**
 * Writes apps/api/openapi.json during `pnpm build`. The app is created but never initialised,
 * so no database or Redis connection is opened. Placeholders fill any missing variables.
 */
const placeholders: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://openapi@localhost:5432/openapi',
  REDIS_URL: 'redis://localhost:6379',
  APP_ORIGIN: 'http://localhost:3000',
  WEB_INTERNAL_URL: 'http://localhost:3000',
  REVALIDATE_SECRET: 'openapi-placeholder-secret-000000000000',
  CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  STORAGE_DIR: './tmp',
  SMS_PROVIDER: 'fake',
  SMS_SENDER_ID: 'ASAFA',
  SMS_RATE_PER_SECOND: '5',
  SMS_WEBHOOK_SECRET: 'openapi-placeholder-secret',
};
for (const [key, value] of Object.entries(placeholders)) process.env[key] ??= value;

async function main(): Promise<void> {
  const { AppModule } = await import('../app.module.js');
  const { configureApp, createOpenApiDocument } = await import('../app.setup.js');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });
  configureApp(app);
  const document = createOpenApiDocument(app);
  writeFileSync(
    join(__dirname, '..', '..', 'openapi.json'),
    `${JSON.stringify(document, null, 2)}\n`,
  );
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`Could not write openapi.json: ${String(error)}\n`);
    process.exit(1);
  },
);
