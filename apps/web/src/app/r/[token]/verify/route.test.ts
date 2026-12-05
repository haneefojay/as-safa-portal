import { afterEach, describe, expect, it, vi } from 'vitest';

const verifyParentLink = vi.fn();
vi.mock('@/lib/parent-results', () => ({ PARENT_VERIFY_COOKIE: 'asafa_plv', verifyParentLink }));

const { POST } = await import('./route');

const TOKEN = 'TestParentLinkToken000';

function post(fields: Record<string, string>) {
  return POST(
    new Request(`http://localhost/r/${TOKEN}/verify`, {
      method: 'POST',
      body: new URLSearchParams(fields),
    }),
    { params: Promise.resolve({ token: TOKEN }) },
  );
}

afterEach(() => verifyParentLink.mockReset());

describe('POST /r/[token]/verify', () => {
  it('sets the verify cookie and sends the parent back to the results', async () => {
    verifyParentLink.mockResolvedValue({
      outcome: 'ok',
      cookie: { value: 'xyz', maxAge: 1800, secure: true },
    });
    const response = await post({ admissionNumber: '  asa/2026/001 ' });
    expect(verifyParentLink).toHaveBeenCalledWith(TOKEN, 'asa/2026/001');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/r/${TOKEN}`);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^asafa_plv=xyz;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//);
  });

  it('reports a wrong number without a cookie', async () => {
    verifyParentLink.mockResolvedValue({ outcome: 'mismatch' });
    const response = await post({ admissionNumber: 'ASA/2026/999' });
    expect(response.headers.get('location')).toBe(`/r/${TOKEN}?error=mismatch`);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('asks again for an empty field without calling the API', async () => {
    const response = await post({ admissionNumber: '   ' });
    expect(response.headers.get('location')).toBe(`/r/${TOKEN}?error=empty`);
    expect(verifyParentLink).not.toHaveBeenCalled();
  });
});
