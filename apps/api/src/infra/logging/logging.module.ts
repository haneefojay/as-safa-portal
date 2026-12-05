import { randomUUID } from 'node:crypto';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { EnvService } from '../../config/env.service';
import { safeLogUrl } from './safe-log-url';

/**
 * Never log passwords, hashes, tokens, session IDs or cookies (ADR-0003, security doc).
 * Phone numbers are masked with maskPhone() before they reach a log call.
 */
export const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["idempotency-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.passwordHash',
  '*.token',
  '*.sessionId',
];

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Reuses a sane incoming X-Request-Id (from Nginx) or creates one. */
export function requestIdFor(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : `req_${randomUUID().replace(/-/g, '')}`;
  res.setHeader('X-Request-Id', id);
  return id;
}

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [EnvService],
      useFactory: (env: EnvService) => ({
        pinoHttp: {
          level: env.get('LOG_LEVEL'),
          genReqId: requestIdFor,
          redact: { paths: REDACT_PATHS, censor: '[redacted]' },
          autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
          serializers: {
            req: (req: { id: unknown; method: unknown; url: unknown }) => ({
              id: req.id,
              method: req.method,
              url: safeLogUrl(req.url),
            }),
            res: (res: { statusCode: unknown }) => ({ statusCode: res.statusCode }),
          },
          transport:
            env.get('NODE_ENV') === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
        },
      }),
    }),
  ],
})
export class LoggingModule {}
