import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { type Request } from 'express';
import { type Role } from '@asafa/shared';
import { type AuthContext } from '../http/auth-context';

export const IS_PUBLIC_KEY = 'asafa:isPublic';
export const ROLES_KEY = 'asafa:roles';
export const ALLOW_DURING_PASSWORD_CHANGE_KEY = 'asafa:allowDuringPasswordChange';
export const SKIP_CSRF_KEY = 'asafa:skipCsrf';

/**
 * Every route declares exactly one of these (security rule). The route-scan test
 * (app.routes.spec.ts) fails otherwise. Enforced by the global guards in AuthModule.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: [Role, ...Role[]]) => SetMetadata(ROLES_KEY, roles);

/** The few routes a user may call before changing a generated password (ADR-0005). */
export const AllowDuringPasswordChange = () => SetMetadata(ALLOW_DURING_PASSWORD_CHANGE_KEY, true);

/**
 * Server-to-server webhooks only (the SMS provider's delivery reports, BE-6.1): they cannot send
 * the CSRF header and carry no cookie. Such a route must be @Public and check its own secret.
 */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

/** The session's user. Only on routes with @Roles (AuthGuard guarantees it is set). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const auth = ctx.switchToHttp().getRequest<Request>().auth;
  if (!auth) throw new Error('CurrentUser used on a route without a session');
  return auth;
});

export type { AuthContext };
