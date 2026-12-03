import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { ErrorCode, type Role } from '@asafa/shared';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { AppException } from '../../../infra/http/app.exception';

/**
 * Role check (ADR-0007, layer 1). A route without @Public or @Roles is refused here as well as
 * by the route-scan test. Scope checks are PolicyService's job.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    const auth = context.switchToHttp().getRequest<Request>().auth;
    if (auth && roles?.includes(auth.role)) return true;
    throw new AppException(403, ErrorCode.FORBIDDEN, 'You do not have access to this.');
  }
}
