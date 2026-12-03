import { SetMetadata } from '@nestjs/common';
import { type Role } from '@asafa/shared';

export const IS_PUBLIC_KEY = 'asafa:isPublic';
export const ROLES_KEY = 'asafa:roles';

/**
 * Every route declares exactly one of these (security rule). The route-scan test
 * (app.routes.spec.ts) fails otherwise. Guards that enforce them arrive in BE-1.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: [Role, ...Role[]]) => SetMetadata(ROLES_KEY, roles);
