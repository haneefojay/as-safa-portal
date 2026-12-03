import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { parseEnv } from './env.schema';
import { EnvService } from './env.service';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      // Local dev reads the repo root .env; tests and production use real variables.
      envFilePath: ['../../.env'],
      ignoreEnvFile: process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'production',
      validate: parseEnv,
      cache: true,
    }),
  ],
  providers: [EnvService],
  exports: [EnvService],
})
export class AppConfigModule {}
