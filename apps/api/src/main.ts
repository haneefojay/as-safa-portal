import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './app.setup';
import { EnvService } from './config/env.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app);

  const env = app.get(EnvService);
  if (env.get('ENABLE_API_DOCS')) setupSwagger(app);

  app.enableShutdownHooks();
  await app.listen(env.get('API_PORT'), '0.0.0.0');
  app.get(Logger).log(`API listening on port ${env.get('API_PORT')}`, 'Bootstrap');
}

void bootstrap();
