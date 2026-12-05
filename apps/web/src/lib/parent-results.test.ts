import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestHeaders = new Headers();
const requestCookies = new Map<string, string>();

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        requestCookies.has(name) ? { name, value: requestCookies.get(name) } : undefined,
    }),
}));
vi.mock('@/env', () => ({ serverEnv: () => ({ API_INTERNAL_URL: 'http://api.internal' }) }));

const {
  clientIp,
  isParentToken,
  loadParentResults,
  readVerifyCookie,
  verifyParentLink,
  PARENT_VERIFY_COOKIE,
} = await import('./parent-results');

const TOKEN = 'TestParentLinkToken000';
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  for (const key of [...requestHeaders.keys()]) requestHeaders.delete(key);
  requestCookies.clear();
});

function json(status: number, body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status, ...init });
}

describe('isParentToken', () => {
  it('accepts only 22 base62 characters', () => {
    expect(isParentToken(TOKEN)).toBe(true);
    expect(isParentToken('test')).toBe(false);
    expect(isParentToken(`${TOKEN.slice(0, 21)}/`)).toBe(false);
    expect(isParentToken(`${TOKEN}A`)).toBe(false);
  });
});

describe('clientIp', () => {
  it('takes the last X-Forwarded-For entry, the one Nginx added', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4, 102.89.4.17' }))).toBe(
      '102.89.4.17',
    );
    expect(clientIp(new Headers({ 'x-forwarded-for': '2c0f:f5c0::1' }))).toBe('2c0f:f5c0::1');
  });

  it('is null without a proxy header or with something that is not an IP', () => {
    expect(clientIp(new Headers())).toBeNull();
    expect(clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4, evil' }))).toBeNull();
  });
});

describe('loadParentResults', () => {
  it('skips the API for something that cannot be a token', async () => {
    await expect(loadParentResults('test')).resolves.toEqual({ kind: 'not-found' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards the parent IP and the verify cookie, never the session cookie', async () => {
    requestHeaders.set('x-forwarded-for', '102.89.4.17');
    requestCookies.set(PARENT_VERIFY_COOKIE, 'opaque');
    requestCookies.set('asafa_sid', 'session');
    fetchMock.mockResolvedValue(json(200, { student: { surname: 'Bello' } }));

    const result = await loadParentResults(TOKEN);

    expect(result).toMatchObject({ kind: 'card', card: { student: { surname: 'Bello' } } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://api.internal/api/v1/public/results/${TOKEN}`);
    const sent = new Headers(init?.headers);
    expect(sent.get('x-forwarded-for')).toBe('102.89.4.17');
    expect(sent.get('cookie')).toBe('asafa_plv=opaque');
    expect(init?.cache).toBe('no-store');
  });

  it.each([
    [401, 'verify'],
    [404, 'not-found'],
    [429, 'rate-limited'],
    [500, 'unavailable'],
  ])('maps %i to %s', async (status, kind) => {
    fetchMock.mockResolvedValue(json(status, { error: { code: 'X', message: 'x' } }));
    await expect(loadParentResults(TOKEN)).resolves.toEqual({ kind });
  });

  it('reads an unreachable API as unavailable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(loadParentResults(TOKEN)).resolves.toEqual({ kind: 'unavailable' });
  });
});

describe('readVerifyCookie', () => {
  it('copies the value, lifetime and Secure flag the API chose', () => {
    expect(
      readVerifyCookie([
        'other=1; Path=/',
        'asafa_plv=abc%2Fdef; Max-Age=1800; Path=/; Expires=Sat, 05 Dec 2026 15:00:00 GMT; HttpOnly; Secure; SameSite=Lax',
      ]),
    ).toEqual({ value: 'abc/def', maxAge: 1800, secure: true });
    expect(readVerifyCookie(['asafa_plv=abc; Path=/; HttpOnly'])).toEqual({
      value: 'abc',
      maxAge: undefined,
      secure: false,
    });
  });

  it('is null when the API set no verify cookie', () => {
    expect(readVerifyCookie([])).toBeNull();
    expect(readVerifyCookie(['asafa_plv=; Path=/'])).toBeNull();
  });
});

describe('verifyParentLink', () => {
  it('posts the Admission Number with the CSRF header and returns the cookie', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, {
        status: 204,
        headers: { 'Set-Cookie': 'asafa_plv=xyz; Max-Age=1800; Path=/; HttpOnly; SameSite=Lax' },
      }),
    );
    await expect(verifyParentLink(TOKEN, 'ASA/2026/001')).resolves.toEqual({
      outcome: 'ok',
      cookie: { value: 'xyz', maxAge: 1800, secure: false },
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://api.internal/api/v1/public/results/${TOKEN}/verify`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('x-requested-with')).toBe('asafa-web');
    expect(init?.body).toBe(JSON.stringify({ admissionNumber: 'ASA/2026/001' }));
  });

  it.each([
    [400, 'mismatch'],
    [429, 'locked'],
    [404, 'not-found'],
    [503, 'unavailable'],
  ])('maps %i to %s', async (status, outcome) => {
    fetchMock.mockResolvedValue(json(status, { error: { code: 'X', message: 'x' } }));
    await expect(verifyParentLink(TOKEN, 'ASA/2026/001')).resolves.toEqual({ outcome });
  });
});
