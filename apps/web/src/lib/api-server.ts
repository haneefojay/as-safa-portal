import 'server-only';
import { type AcademicContext, type MeResponse, type PublicSchool, type Role } from '@asafa/shared';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { serverEnv } from '@/env';
import { ApiError, toApiError } from './api-client';
import { CHANGE_PASSWORD_PATH } from './auth-redirect';
import { SESSION_COOKIE } from './session-cookie';

/**
 * Server-side API call (server components, route handlers). Forwards only the session cookie to
 * `API_INTERNAL_URL`, never caches, and throws ApiError in the ADR-0004 shape (or redirects to
 * the change-password form while one is required).
 */
export async function apiServer<T>(path: string, init: RequestInit = {}): Promise<T> {
  const sid = (await cookies()).get(SESSION_COOKIE)?.value;
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Requested-With', 'asafa-web');
  if (sid) headers.set('Cookie', `${SESSION_COOKIE}=${sid}`);

  const url = `${serverEnv().API_INTERNAL_URL}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'The web server could not reach the API.',
    });
  }
  if (!response.ok) {
    const error = await toApiError(response);
    // A pending password change blocks every call but /auth/me, logout and the change itself.
    // The portal layout redirects too, but pages render alongside it, so their calls land here.
    if (error.code === 'PASSWORD_CHANGE_REQUIRED') redirect(CHANGE_PASSWORD_PATH);
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * The logged-in user (`GET /auth/me`), or null when there is no valid session. Cached per
 * request, so layouts and pages can both ask without a second call.
 */
export const getCurrentUser = cache(async (): Promise<MeResponse | null> => {
  const sid = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sid) return null;
  try {
    return await apiServer<MeResponse>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

/**
 * The logged-in user if their role is one of `roles`; otherwise a 404 (out of scope = not found,
 * as the API does). The portal layout has already sent people without a session to the login.
 */
export async function requireRole(...roles: Role[]): Promise<MeResponse> {
  const me = await getCurrentUser();
  if (!me || !roles.includes(me.user.role)) notFound();
  return me;
}

/**
 * The active session and term (`GET /academic-context`), cached per request so the portal header
 * and the page share one call. Throws like `apiServer`; callers decide whether that is fatal.
 */
export const getAcademicContext = cache((): Promise<AcademicContext> =>
  apiServer<AcademicContext>('/academic-context'),
);

/**
 * School name, motto, address and logo (`GET /public/school`, FE-4.5), cached per request.
 * Null when the API cannot be reached, so the login page still renders with the built-in name.
 */
export const getPublicSchool = cache(async (): Promise<PublicSchool | null> => {
  try {
    return await apiServer<PublicSchool>('/public/school');
  } catch {
    return null;
  }
});
