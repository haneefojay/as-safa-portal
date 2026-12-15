import { type NextRequest, NextResponse } from 'next/server';
import { CHANGE_PASSWORD_PATH, PATH_HEADER, isPortalPath, loginUrl } from '@/lib/auth-redirect';
import { contentSecurityPolicy, createNonce } from '@/lib/csp';
import { SESSION_COOKIE } from '@/lib/session-cookie';

const CSP = 'Content-Security-Policy';

/**
 * 1. Cheap gate only (ADR-0016): no session cookie on a portal page → login. Whether the session
 *    is valid, and what the user may see, is decided by the API (`GET /auth/me` in the layout).
 * 2. A per-request nonce Content-Security-Policy on the dynamic routes (ADR-0022). Next.js reads
 *    the nonce from the request's CSP header and puts it on the scripts it renders.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const needsSession = isPortalPath(pathname) || pathname === CHANGE_PASSWORD_PATH;

  if (needsSession && !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL(loginUrl(`${pathname}${search}`), request.url));
  }

  const policy = contentSecurityPolicy({
    nonce: createNonce(),
    dev: process.env.NODE_ENV !== 'production',
  });
  const headers = new Headers(request.headers);
  headers.set(CSP, policy);
  if (needsSession) headers.set(PATH_HEADER, `${pathname}${search}`);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP, policy);
  return response;
}

// Must match NONCE_ROUTES in lib/csp.ts (Next.js needs the matcher written out literally).
export const config = {
  matcher: [
    '/admin/:path*',
    '/teacher/:path*',
    '/student/:path*',
    '/change-password',
    '/login',
    '/r/:path*',
  ],
};
