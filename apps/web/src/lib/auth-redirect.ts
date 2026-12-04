import { ErrorCode, Role } from '@asafa/shared';
import { isApiError } from './api-client';

/** Path prefixes of the logged-in portal (route group `(portal)`). */
export const PORTAL_PREFIXES = ['/admin', '/teacher', '/student'] as const;

export function isPortalPath(path: string): boolean {
  return PORTAL_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * A `next` value is followed only if it is a same-origin portal path (FE-1.1), so a link like
 * `/login?next=https://evil.example` or `//evil.example` cannot send people elsewhere.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  let url: URL;
  try {
    url = new URL(next, 'http://portal.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'http://portal.invalid') return null;
  if (!isPortalPath(url.pathname)) return null;
  return `${url.pathname}${url.search}`;
}

export function loginUrl(currentPath?: string | null): string {
  const next = safeNextPath(currentPath);
  return next ? `/login?next=${encodeURIComponent(next)}` : '/login';
}

export const CHANGE_PASSWORD_PATH = '/change-password';

/** Request header set by `src/proxy.ts`: the portal page being opened (for `?next=`). */
export const PATH_HEADER = 'x-asafa-path';

/**
 * Where the app should send the user after an API error, or null to show the error in place:
 * 401 → login (keeping the page to come back to), 403 PASSWORD_CHANGE_REQUIRED → change password.
 */
export function authRedirectFor(error: unknown, currentPath: string): string | null {
  if (!isApiError(error)) return null;
  if (error.status === 401) return loginUrl(currentPath);
  if (error.status === 403 && error.code === ErrorCode.PASSWORD_CHANGE_REQUIRED) {
    return currentPath === CHANGE_PASSWORD_PATH ? null : CHANGE_PASSWORD_PATH;
  }
  return null;
}

/** Each role's home page (FE-1.2). */
export function roleHome(role: Role): string {
  if (role === Role.TEACHER) return '/teacher';
  if (role === Role.STUDENT) return '/student';
  return '/admin';
}

/**
 * Where to go after logging in (FE-1.1): the change-password form while a change is pending;
 * otherwise `next` if it is a safe portal path inside this role's own area (a student sent to
 * `/admin/...` would only meet a 404); otherwise the role's home.
 */
export function destinationAfterLogin(
  user: { role: Role; mustChangePassword: boolean },
  next: string | null | undefined,
): string {
  if (user.mustChangePassword) return CHANGE_PASSWORD_PATH;
  const home = roleHome(user.role);
  const safe = safeNextPath(next);
  if (safe && (safe === home || safe.startsWith(`${home}/`) || safe.startsWith(`${home}?`))) {
    return safe;
  }
  return home;
}
