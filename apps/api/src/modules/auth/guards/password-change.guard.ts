import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { ErrorCode } from '@asafa/shared';
import { ALLOW_DURING_PASSWORD_CHANGE_KEY } from '../../../common/decorators/auth.decorators';
import { AppException } from '../../../infra/http/app.exception';

/**
 * ADR-0005: while `mustChangePassword` is true, only `GET /auth/me`, `POST /auth/change-password`
 * and `POST /auth/logout` are allowed.
 */
@Injectable()
export class PasswordChangeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const auth = context.switchToHttp().getRequest<Request>().auth;
    if (!auth?.mustChangePassword) return true;
    const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed) return true;
    throw new AppException(
      403,
      ErrorCode.PASSWORD_CHANGE_REQUIRED,
      'Please change your password first.',
    );
  }
}
