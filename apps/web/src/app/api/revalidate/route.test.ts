import { REVALIDATE_SECRET_HEADER } from '@asafa/shared';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const revalidatePath = vi.fn<(path: string) => void>();
vi.mock('next/cache', () => ({
  revalidatePath: (path: string) => {
    revalidatePath(path);
  },
}));
vi.mock('@/env', () => ({
  serverEnv: () => ({ REVALIDATE_SECRET: 'test-revalidate-secret-0000000000000000' }),
}));

const { POST } = await import('./route');

function request(body: unknown, secret?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (secret) headers.set(REVALIDATE_SECRET_HEADER, secret);
  return new NextRequest('http://localhost/api/revalidate', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const SECRET = 'test-revalidate-secret-0000000000000000';

describe('POST /api/revalidate', () => {
  beforeEach(() => revalidatePath.mockClear());

  it('refuses a request without the secret', async () => {
    const response = await POST(request({ paths: ['/news'] }));
    expect(response.status).toBe(401);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses a wrong secret', async () => {
    const response = await POST(request({ paths: ['/news'] }, 'wrong'));
    expect(response.status).toBe(401);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses paths that are not site paths, and bodies that are not JSON', async () => {
    expect((await POST(request({ paths: ['https://evil.example'] }, SECRET))).status).toBe(400);
    expect((await POST(request({ paths: [] }, SECRET))).status).toBe(400);
    expect((await POST(request('not json', SECRET))).status).toBe(400);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('rebuilds each page the API lists', async () => {
    const paths = ['/', '/news', '/news/sports-day', '/sitemap.xml'];
    const response = await POST(request({ paths }, SECRET));
    expect(response.status).toBe(200);
    expect(revalidatePath.mock.calls.map(([path]) => path)).toEqual(paths);
  });
});
