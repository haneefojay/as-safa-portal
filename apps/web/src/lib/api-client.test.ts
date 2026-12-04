import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from './api-client';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient', () => {
  it('calls same-origin /api/v1 with the session cookie and CSRF header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.post(
      '/students',
      { firstName: 'Aisha' },
      { headers: { 'Idempotency-Key': 'k-1' } },
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/students');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.body).toBe(JSON.stringify({ firstName: 'Aisha' }));
    expect(init.headers).toMatchObject({
      'X-Requested-With': 'asafa-web',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'k-1',
    });
  });

  it('builds query strings and skips empty values', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await apiClient.get('/students', {
      query: { page: 2, q: 'bello', classId: undefined, sort: '' },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/students?page=2&q=bello');
  });

  it('parses the ADR-0004 error shape into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: 'VALIDATION_FAILED',
              message: 'Test 1 must be between 0 and 20.',
              details: [{ path: ['rows', 3, 'test1'], message: 'Must be at most 20' }],
              requestId: 'req_01',
            },
          },
          400,
        ),
      ),
    );

    const error = await apiClient.get('/scores').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Test 1 must be between 0 and 20.',
      requestId: 'req_01',
      details: [{ path: ['rows', 3, 'test1'], message: 'Must be at most 20' }],
    });
  });

  it('maps a non-JSON error page (e.g. Nginx 502) to a code from the status', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response('<html>Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
        ),
    );
    const error = await apiClient.get('/auth/me').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'SERVICE_UNAVAILABLE' });
  });

  it('reports a dropped connection as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await apiClient.get('/auth/me').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('returns undefined for 204 No Content', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(apiClient.post('/auth/logout')).resolves.toBeUndefined();
  });
});
