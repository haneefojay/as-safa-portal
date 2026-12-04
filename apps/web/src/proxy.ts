import { type NextRequest, NextResponse } from 'next/server';
import { CHANGE_PASSWORD_PATH, PATH_HEADER, isPortalPath, loginUrl } from '@/lib/auth-redirect';
import { SESSION_COOKIE } from '@/lib/session-cookie';

/**
 * Cheap gate only (ADR-0016): no session cookie on a portal page → login. Whether the session
 * is valid, and what the user may see, is decided by the API (`GET /auth/me` in the layout).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const needsSession = isPortalPath(pathname) || pathname === CHANGE_PASSWORD_PATH;
  if (!needsSession) return NextResponse.next();

  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL(loginUrl(`${pathname}${search}`), request.url));
  }

  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, `${pathname}${search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/admin/:path*', '/teacher/:path*', '/student/:path*', '/change-password'],
};
