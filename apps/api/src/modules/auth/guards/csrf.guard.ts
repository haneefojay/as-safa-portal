import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { ErrorCode } from '@asafa/shared';
import { SKIP_CSRF_KEY } from '../../../common/decorators/auth.decorators';
import { EnvService } from '../../../config/env.service';
import { AppException } from '../../../infra/http/app.exception';

export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'asafa-web';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * ADR-0005 CSRF defence, on top of SameSite=Lax cookies: every state-changing request sends
 * `X-Requested-With: asafa-web`, and a browser-sent `Origin` must be the web app's origin.
 * Server-side calls from Next.js may omit `Origin`; they still need the header.
 * Routes marked @SkipCsrf (provider webhooks, authenticated by a secret) are exempt.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigin: string;

  constructor(
    env: EnvService,
    private readonly reflector: Reflector,
  ) {
    this.allowedOrigin = new URL(env.get('APP_ORIGIN')).origin;
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (
      this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }

    const origin = req.get('origin');
    if (
      req.get(CSRF_HEADER) !== CSRF_HEADER_VALUE ||
      (origin !== undefined && origin !== this.allowedOrigin)
    ) {
      throw new AppException(
        403,
        ErrorCode.CSRF_REJECTED,
        'This request was blocked. Reload the page and try again.',
      );
    }
    return true;
  }
}
