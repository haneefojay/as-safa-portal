import { randomInt, randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { EnvService } from '../src/config/env.service';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { MAX_FAILURES_PER_IP } from '../src/modules/auth/login-throttle.service';
import { ParentLinkService } from '../src/modules/parent-links/parent-link.service';
import { createTestApp } from './utils/create-test-app';
import { createSession, createUser } from './utils/fixtures';
import { api, CSRF, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';
import { createCompleteClass } from './utils/results';

/**
 * BE-9.4 checks for the production setup: cookies are Secure there, and behind Nginx (trust proxy
 * = 1, Nginx appends the client IP to X-Forwarded-For) limits and audit rows use the real
 * client's IP, which a client cannot spoof by sending its own X-Forwarded-For.
 */
describe('production hardening (BE-9.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    // The API reads NODE_ENV once at start; this switches the same instance to production rules.
    Object.defineProperty(app.get(EnvService), 'isProduction', { get: () => true });
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  const cookies = (res: request.Response): string[] =>
    (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];

  const expectHardened = (cookie: string) => {
    expect(cookie).toMatch(/; Secure(;|$)/);
    expect(cookie).toMatch(/; HttpOnly(;|$)/);
    expect(cookie).toMatch(/; SameSite=Lax(;|$)/);
  };

  it('sets the session cookie Secure, HttpOnly and SameSite=Lax, and clears it the same way', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .send({ loginId: admin.loginId, password: admin.password })
      .expect(200);
    const [session] = cookies(res);
    expect(session).toMatch(/^asafa_sid=/);
    expectHardened(session ?? '');

    const out = await api(app, session?.split(';')[0]).post('/auth/logout').expect(204);
    const [cleared] = cookies(out);
    expect(cleared).toMatch(/^asafa_sid=;/);
    expectHardened(cleared ?? '');
  });

  it("sets the parent page's Admission Number cookie Secure, HttpOnly and SameSite=Lax", async () => {
    const session = await createSession(prisma, { current: true });
    const termId = session.termIds[0];
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const adminCookie = await login(app, admin.loginId, admin.password);
    const klass = await createCompleteClass(prisma, {
      sessionId: session.id,
      termId,
      enteredBy: admin,
      size: 1,
      name: 'JSS2 A',
      firstNames: ['Amina'],
    });
    await api(app, adminCookie)
      .post(`/classes/${klass.classId}/terms/${termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    await prisma.schoolSetting.create({
      data: { key: 'parentLink.requireAdmissionNumber', value: true },
    });
    const amina = klass.students[0]!;
    const links = app.get(ParentLinkService);
    const { token } = await prisma.$transaction((tx) =>
      links.rotate(tx, amina.enrollmentId, termId),
    );

    const res = await api(app)
      .post(`/public/results/${token}/verify`)
      .send({ admissionNumber: amina.admissionNumber })
      .expect(204);
    const [unlock] = cookies(res);
    expect(unlock).toMatch(/^asafa_plv=/);
    expectHardened(unlock ?? '');
  });

  describe('client IP behind Nginx', () => {
    const failLogin = (forwardedFor: string) =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set(CSRF)
        .set('X-Forwarded-For', forwardedFor)
        .send({ loginId: `NOBODY-${randomInt(1_000_000)}`, password: 'wrong-password' });

    it('limits the real client IP, whatever the client puts in X-Forwarded-For', async () => {
      // Nginx appends the address it saw: "<whatever the client sent>, <real client>".
      for (let i = 0; i < MAX_FAILURES_PER_IP; i += 1) {
        await failLogin(`198.51.100.${i}, 203.0.113.7`).expect(401);
      }
      await failLogin('192.0.2.99, 203.0.113.7').expect(429);
      await failLogin('203.0.113.7').expect(429);
      // Another school's address, or a phone on mobile data, is unaffected.
      await failLogin('203.0.113.7, 203.0.113.8').expect(401);
    });

    it('records the real client IP in the audit log', async () => {
      const admin = await createUser(prisma, { role: 'ADMIN' });
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set(CSRF)
        .set('X-Forwarded-For', '10.9.9.9, 203.0.113.20')
        .send({ loginId: admin.loginId, password: admin.password })
        .expect(200);
      const row = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'auth.login.success' },
      });
      expect(row.ip).toBe('203.0.113.20');
    });
  });
});
