import { NextResponse } from 'next/server';
import { PARENT_VERIFY_COOKIE, verifyParentLink } from '@/lib/parent-results';

/**
 * The Admission Number form on the parent page (Q19), posted as a plain HTML form so it works
 * without JavaScript. Not a server action: the page's `Referrer-Policy: no-referrer` (ADR-0014)
 * makes browsers send `Origin: null`, which Next.js refuses for server actions. No CSRF check is
 * needed here: a forged post can only unlock a link the sender already has, for the browser that
 * sent it, and the API limits tries per link (3 in 10 minutes).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  const page = `/r/${encodeURIComponent(token)}`;
  const form = await request.formData().catch(() => null);
  const value = form?.get('admissionNumber');
  const admissionNumber = typeof value === 'string' ? value.trim().slice(0, 50) : '';
  if (!admissionNumber) return seeOther(`${page}?error=empty`);

  const { outcome, cookie } = await verifyParentLink(token, admissionNumber);
  if (outcome !== 'ok' || !cookie) return seeOther(`${page}?error=${outcome}`);
  const response = seeOther(page);
  response.cookies.set(PARENT_VERIFY_COOKIE, cookie.value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: cookie.maxAge,
    secure: cookie.secure,
  });
  return response;
}

/** A relative 303, so the browser stays on whatever host Nginx served (no internal host leaks). */
function seeOther(location: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: location } });
}
