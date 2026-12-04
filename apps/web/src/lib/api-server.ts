import 'server-only';
import { type MeResponse } from '@asafa/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverEnv } from '@/env';
import { ApiError, toApiError } from './api-client';
import { SESSION_COOKIE } from './session-cookie';

/**
 * Server-side API call (server components, route handlers). Forwards only the session cookie to
 * `API_INTERNAL_URL`, never caches, and throws ApiError in the ADR-0004 shape.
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
  if (!response.ok) throw await toApiError(response);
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
