import { type NextRequest, NextResponse } from 'next/server';
import { apiServer } from '@/lib/api-server';
import { SESSION_COOKIE } from '@/lib/session-cookie';

/**
 * `POST /logout` (FE-1.1): a plain form post, so it works before JavaScript has loaded. Ends the
 * session in the API, clears the cookie and goes to the login page. POST only, and only from our
 * own pages (the session cookie is SameSite=Lax, and the Origin is checked), so a link elsewhere
 * cannot log anybody out.
 */
export async function POST(request: NextRequest) {
  // Compare hosts, not origins: behind Nginx the app itself is reached over plain http.
  const origin = request.headers.get('origin');
  if (origin !== null && hostOf(origin) !== request.headers.get('host')) {
    return new NextResponse(null, { status: 403 });
  }

  if (request.cookies.has(SESSION_COOKIE)) {
    try {
      await apiServer('/auth/logout', { method: 'POST' });
    } catch {
      // Already ended or the API is unreachable: clearing the cookie still logs this phone out.
    }
  }

  const response = NextResponse.redirect(new URL('/login', request.url), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}
