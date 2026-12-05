import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

export const CSRF = { 'X-Requested-With': 'asafa-web' } as const;

/** The `asafa_sid=...` pair from a response, for the Cookie header. */
export function sessionCookieFrom(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((value) => value.startsWith('asafa_sid='));
  if (!cookie) throw new Error('No session cookie in response');
  return cookie.split(';')[0] ?? '';
}

export async function login(
  app: NestExpressApplication,
  loginId: string,
  password: string,
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .set(CSRF)
    .send({ loginId, password })
    .expect(200);
  return sessionCookieFrom(res);
}

/** A request builder with the CSRF header and an optional session cookie. */
export function api(app: NestExpressApplication, cookie?: string) {
  const server = app.getHttpServer();
  const wrap = (test: request.Test) => {
    test.set(CSRF);
    if (cookie) test.set('Cookie', cookie);
    return test;
  };
  return {
    get: (path: string) => wrap(request(server).get(`/api/v1${path}`)),
    post: (path: string) => wrap(request(server).post(`/api/v1${path}`)),
    patch: (path: string) => wrap(request(server).patch(`/api/v1${path}`)),
    put: (path: string) => wrap(request(server).put(`/api/v1${path}`)),
    delete: (path: string) => wrap(request(server).delete(`/api/v1${path}`)),
  };
}

/** One field from every item of a response list (response bodies are untyped). */
export function pluck<T = string>(items: unknown, key: string): T[] {
  return (items as Record<string, T>[]).map((item) => item[key]!);
}

/** Supertest: collect a binary body (PDF, xlsx, zip) into a Buffer. Use with `.buffer(true)`. */
export function binary(
  res: request.Response,
  done: (err: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on('end', () => done(null, Buffer.concat(chunks)));
}
