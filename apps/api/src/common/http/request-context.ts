import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import { type NextFunction, type Request, type Response } from 'express';

export interface RequestContext {
  requestId?: string;
  ip?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Request ID and client IP for code far from the controller (audit rows, logs). */
export function currentRequestContext(): RequestContext {
  return storage.getStore() ?? {};
}

/** Runs after pino-http (which sets `req.id`), so the request ID matches the logs. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request & { id?: unknown }, _res: Response, next: NextFunction): void {
    storage.run({ requestId: typeof req.id === 'string' ? req.id : undefined, ip: req.ip }, next);
  }
}
