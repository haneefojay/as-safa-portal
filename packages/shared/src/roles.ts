/** One role per user (ADR-0006). Values match the Prisma `Role` enum. */
export const Role = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const ROLES: readonly Role[] = Object.values(Role);

/** Roles that can manage the school (users, structure, publishing). */
export const ADMIN_ROLES: readonly Role[] = [Role.SUPER_ADMIN, Role.ADMIN];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}
