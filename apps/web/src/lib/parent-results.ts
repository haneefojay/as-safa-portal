import 'server-only';
import { isIP } from 'node:net';
import { type PublicReportCard } from '@asafa/shared';
import { cookies, headers } from 'next/headers';
import { serverEnv } from '@/env';

/**
 * Parent results page (FE-6.1, ADR-0014). Calls the public results API from the web server.
 *
 * Two things differ from `apiServer`:
 * - The parent's IP is forwarded. The API rate limits `/public/results/*` per IP (30 a minute)
 *   and trusts one proxy hop, so without it every parent would share the web server's limit.
 * - The Admission Number check cookie (`asafa_plv`, Q19) is forwarded, not the session cookie.
 */

/** Set by the API after a correct Admission Number (BE-6.2); opaque, httpOnly, 30 minutes. */
export const PARENT_VERIFY_COOKIE = 'asafa_plv';

/** Tokens are 22 base62 characters (ADR-0014). Anything else cannot be a link: skip the API. */
const TOKEN = /^[0-9A-Za-z]{22}$/;

export function isParentToken(token: string): boolean {
  return TOKEN.test(token);
}

/**
 * The parent's IP: the last entry of `X-Forwarded-For`, which Nginx appends with the address it
 * saw (`$proxy_add_x_forwarded_for`). Earlier entries come from the client and are ignored.
 * Null when there is no proxy in front (local development).
 */
export function clientIp(requestHeaders: Headers): string | null {
  const forwarded = requestHeaders.get('x-forwarded-for');
  if (!forwarded) return null;
  const last = forwarded.split(',').at(-1)?.trim() ?? '';
  return isIP(last) ? last : null;
}

export type ParentResults =
  | { kind: 'card'; card: PublicReportCard }
  | { kind: 'verify' }
  | { kind: 'not-found' }
  | { kind: 'rate-limited' }
  | { kind: 'unavailable' };

async function publicHeaders(): Promise<Headers> {
  const out = new Headers({ Accept: 'application/json', 'X-Requested-With': 'asafa-web' });
  const ip = clientIp(await headers());
  if (ip) out.set('X-Forwarded-For', ip);
  const verified = (await cookies()).get(PARENT_VERIFY_COOKIE)?.value;
  if (verified) out.set('Cookie', `${PARENT_VERIFY_COOKIE}=${verified}`);
  return out;
}

function resultsUrl(token: string, suffix = ''): string {
  return `${serverEnv().API_INTERNAL_URL}/api/v1/public/results/${token}${suffix}`;
}

/** `GET /public/results/:token`. Unknown, revoked and unpublished links all read as not found. */
export async function loadParentResults(token: string): Promise<ParentResults> {
  if (!isParentToken(token)) return { kind: 'not-found' };
  let response: Response;
  try {
    response = await fetch(resultsUrl(token), {
      headers: await publicHeaders(),
      cache: 'no-store',
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (response.ok) return { kind: 'card', card: (await response.json()) as PublicReportCard };
  if (response.status === 401) return { kind: 'verify' };
  if (response.status === 404) return { kind: 'not-found' };
  if (response.status === 429) return { kind: 'rate-limited' };
  return { kind: 'unavailable' };
}

export type VerifyOutcome = 'ok' | 'mismatch' | 'locked' | 'not-found' | 'unavailable';

export type VerifyCookie = { value: string; maxAge: number | undefined; secure: boolean };

/**
 * The verify cookie from the API's `Set-Cookie`, with the attributes the browser needs: same
 * name, value, lifetime and `Secure` as the API chose. Null when the response set none.
 */
export function readVerifyCookie(setCookies: string[]): VerifyCookie | null {
  const raw = setCookies.find((line) => line.startsWith(`${PARENT_VERIFY_COOKIE}=`));
  if (!raw) return null;
  const [pair = '', ...attributes] = raw.split(';').map((part) => part.trim());
  const value = pair.slice(PARENT_VERIFY_COOKIE.length + 1);
  if (!value) return null;
  const maxAgeAttribute = attributes.find((a) => a.toLowerCase().startsWith('max-age='));
  const maxAge = maxAgeAttribute ? Number(maxAgeAttribute.split('=')[1]) : undefined;
  return {
    value: decodeURIComponent(value),
    maxAge: Number.isFinite(maxAge) ? maxAge : undefined,
    secure: attributes.some((a) => a.toLowerCase() === 'secure'),
  };
}

/**
 * `POST /public/results/:token/verify` (only when the school switched the check on). On success
 * returns the API's cookie for the caller to set on the browser (path `/`, so the page and the
 * direct PDF link, `/api/v1/public/results/:token/pdf` on the same origin, both send it).
 */
export async function verifyParentLink(
  token: string,
  admissionNumber: string,
): Promise<{ outcome: VerifyOutcome; cookie?: VerifyCookie }> {
  if (!isParentToken(token)) return { outcome: 'not-found' };
  const requestHeaders = await publicHeaders();
  requestHeaders.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(resultsUrl(token, '/verify'), {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({ admissionNumber }),
      cache: 'no-store',
    });
  } catch {
    return { outcome: 'unavailable' };
  }
  if (response.ok) {
    const cookie = readVerifyCookie(response.headers.getSetCookie());
    return cookie ? { outcome: 'ok', cookie } : { outcome: 'unavailable' };
  }
  if (response.status === 400) return { outcome: 'mismatch' };
  if (response.status === 429) return { outcome: 'locked' };
  if (response.status === 404) return { outcome: 'not-found' };
  return { outcome: 'unavailable' };
}
