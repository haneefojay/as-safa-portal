import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { createTestApp } from './utils/create-test-app';
import { createStudentUser, createTeacherUser, createUser, TEST_PASSWORD } from './utils/fixtures';
import { api, CSRF, login, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('auth (BE-1.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  const loginRequest = (body: object, ip = '10.0.0.1') =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .set('X-Forwarded-For', ip)
      .send(body);

  describe('POST /auth/login', () => {
    it('sets an HttpOnly session cookie and returns the user', async () => {
      const admin = await createUser(prisma, {
        role: 'ADMIN',
        loginId: 'mrs.bello',
        displayName: 'Mrs Bello',
      });
      const res = await loginRequest({ loginId: ' Mrs.Bello ', password: admin.password }).expect(
        200,
      );

      expect(res.body).toEqual({
        user: { id: admin.id, role: 'ADMIN', displayName: 'Mrs Bello', mustChangePassword: false },
      });
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^asafa_sid=[A-Za-z0-9_-]{43};/);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).toMatch(/Path=\//);

      const row = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
      expect(row.lastLoginAt).not.toBeNull();
      const audit = await prisma.auditLog.findMany({ where: { action: 'auth.login.success' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        actorUserId: admin.id,
        actorRole: 'ADMIN',
        entityId: admin.id,
      });
      expect(audit[0]?.requestId).toMatch(/^req_/);
    });

    it('stores only the hash of the session ID in Redis', async () => {
      const user = await createUser(prisma, { role: 'ADMIN' });
      const cookie = await login(app, user.loginId, user.password);
      const sid = cookie.split('=')[1] ?? '';
      expect(await redis.client.exists(`sess:${sid}`)).toBe(0);
      expect(await redis.client.keys('sess:*')).toHaveLength(1);
    });

    it('rejects a wrong password with a generic 401', async () => {
      const user = await createUser(prisma, { role: 'TEACHER' });
      const res = await loginRequest({ loginId: user.loginId, password: 'wrong-password' }).expect(
        401,
      );
      expect(res.body.error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect login details.',
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('rejects an unknown Login ID the same way, after verifying the dummy hash', async () => {
      const passwords = app.get(PasswordService);
      const verify = jest.spyOn(passwords, 'verify');
      const res = await loginRequest({ loginId: 'NOBODY', password: 'whatever-123' }).expect(401);
      expect(res.body.error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect login details.',
      });
      expect(verify).toHaveBeenCalledWith(passwords.dummyHash, 'whatever-123');
      verify.mockRestore();
    });

    it('locks the Login ID on the 6th attempt after 5 failures (423), even with the right password', async () => {
      const user = await createUser(prisma, { role: 'STUDENT' });
      for (let i = 0; i < 5; i += 1) {
        await loginRequest({ loginId: user.loginId, password: 'wrong-password' }).expect(401);
      }
      const res = await loginRequest({ loginId: user.loginId, password: user.password }).expect(
        423,
      );
      expect(res.body.error.code).toBe('ACCOUNT_TEMPORARILY_LOCKED');
    });

    it('blocks an IP after 30 failed attempts in 15 minutes (429), other IPs unaffected', async () => {
      for (let i = 0; i < 30; i += 1) {
        await loginRequest({ loginId: `nobody-${i}`, password: 'x' }, '10.9.9.9').expect(401);
      }
      const user = await createUser(prisma, { role: 'STUDENT' });
      const res = await loginRequest(
        { loginId: user.loginId, password: user.password },
        '10.9.9.9',
      ).expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
      await loginRequest({ loginId: user.loginId, password: user.password }, '10.9.9.10').expect(
        200,
      );
    });

    it('does not count successful logins against the IP (a class logging in together)', async () => {
      const users = await Promise.all(
        Array.from({ length: 40 }, () => createUser(prisma, { role: 'STUDENT' })),
      );
      for (const user of users) {
        await loginRequest({ loginId: user.loginId, password: user.password }, '10.7.7.7').expect(
          200,
        );
      }
    });

    it('rejects a revoked user with the same generic 401', async () => {
      const user = await createUser(prisma, { role: 'TEACHER', status: 'REVOKED' });
      const res = await loginRequest({ loginId: user.loginId, password: user.password }).expect(
        401,
      );
      expect(res.body.error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect login details.',
      });
    });

    it('validates the body', async () => {
      const res = await loginRequest({ loginId: '' }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('CSRF', () => {
    it('rejects a POST without X-Requested-With (403)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ loginId: 'a', password: 'b' })
        .expect(403);
      expect(res.body.error.code).toBe('CSRF_REJECTED');
    });

    it('rejects a POST from another Origin (403)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set(CSRF)
        .set('Origin', 'https://evil.example')
        .send({ loginId: 'a', password: 'b' })
        .expect(403);
      expect(res.body.error.code).toBe('CSRF_REJECTED');
    });

    it('accepts the app origin', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set(CSRF)
        .set('Origin', 'http://localhost:3000')
        .send({ loginId: 'a', password: 'b' })
        .expect(401);
    });
  });

  describe('sessions', () => {
    it('requires a session on protected routes (401)', async () => {
      await api(app).get('/auth/me').expect(401);
      await api(app, 'asafa_sid=not-a-real-session-id-not-a-real-session-id1')
        .get('/auth/me')
        .expect(401);
    });

    it('logout deletes the session and clears the cookie', async () => {
      const user = await createUser(prisma, { role: 'ADMIN' });
      const cookie = await login(app, user.loginId, user.password);
      await api(app, cookie).get('/auth/me').expect(200);
      const res = await api(app, cookie).post('/auth/logout').expect(204);
      expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^asafa_sid=;/);
      await api(app, cookie).get('/auth/me').expect(401);
    });
  });

  describe('GET /auth/me', () => {
    it('returns the student summary', async () => {
      const student = await createStudentUser(prisma, {
        admissionNumber: 'asa/2020/001',
        firstName: 'Aisha',
        lastName: 'Bello',
      });
      const cookie = await login(app, 'asa/2020/001', student.password);
      const res = await api(app, cookie).get('/auth/me').expect(200);
      expect(res.body).toEqual({
        user: {
          id: student.id,
          role: 'STUDENT',
          displayName: 'Aisha Bello',
          mustChangePassword: false,
          loginId: 'ASA/2020/001',
        },
        profile: {
          kind: 'STUDENT',
          firstName: 'Aisha',
          middleName: null,
          lastName: 'Bello',
          admissionNumber: 'ASA/2020/001',
          className: null,
        },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|parentPhone/);
    });

    it('returns the teacher summary with the Teacher ID', async () => {
      const teacher = await createTeacherUser(prisma, { teacherNumber: 'asa/t/014' });
      const cookie = await login(app, 'ASA/T/014', teacher.password);
      const res = await api(app, cookie).get('/auth/me').expect(200);
      expect(res.body.profile).toEqual({
        kind: 'TEACHER',
        firstName: 'Musa',
        lastName: expect.stringMatching(/^Adebayo/),
        teacherNumber: 'ASA/T/014',
      });
    });

    it('returns a plain profile for admins', async () => {
      const admin = await createUser(prisma, { role: 'SUPER_ADMIN' });
      const cookie = await login(app, admin.loginId, admin.password);
      const res = await api(app, cookie).get('/auth/me').expect(200);
      expect(res.body.profile).toEqual({ kind: 'ADMIN' });
    });
  });

  describe('forced password change', () => {
    it('blocks other routes with 403 PASSWORD_CHANGE_REQUIRED until the password is changed', async () => {
      const user = await createUser(prisma, {
        role: 'ADMIN',
        mustChangePassword: true,
        password: 'Ab3dEf',
      });
      const cookie = await login(app, user.loginId, 'Ab3dEf');

      const me = await api(app, cookie).get('/auth/me').expect(200);
      expect(me.body.user.mustChangePassword).toBe(true);
      // A protected route other than me/change-password/logout.
      const blocked = await api(app, cookie).get('/audit-logs').expect(403);
      expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

      const changed = await api(app, cookie)
        .post('/auth/change-password')
        .send({
          currentPassword: 'Ab3dEf',
          newPassword: 'Jollof-Rice-2026',
          confirmPassword: 'Jollof-Rice-2026',
        })
        .expect(200);
      expect(changed.body.user.mustChangePassword).toBe(false);
      const newCookie = sessionCookieFrom(changed);

      // The old session no longer works; the new one does, and the new password logs in.
      await api(app, cookie).get('/auth/me').expect(401);
      await api(app, newCookie).get('/audit-logs').expect(200);
      await login(app, user.loginId, 'Jollof-Rice-2026');

      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.mustChangePassword).toBe(false);
      expect(row.passwordChangedAt).not.toBeNull();
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'user.password.changed' },
      });
      expect(audit).toMatchObject({ actorUserId: user.id, entityId: user.id });
      expect(JSON.stringify(audit)).not.toContain('Jollof');
    });

    it('ends sessions on other devices too', async () => {
      const user = await createUser(prisma, { role: 'TEACHER' });
      const phone = await login(app, user.loginId, user.password);
      const laptop = await login(app, user.loginId, user.password);
      await api(app, laptop)
        .post('/auth/change-password')
        .send({
          currentPassword: user.password,
          newPassword: 'Ewa-Agoyin-77',
          confirmPassword: 'Ewa-Agoyin-77',
        })
        .expect(200);
      await api(app, phone).get('/auth/me').expect(401);
    });

    it('rejects a wrong current password', async () => {
      const user = await createUser(prisma, { role: 'STUDENT' });
      const cookie = await login(app, user.loginId, user.password);
      const res = await api(app, cookie)
        .post('/auth/change-password')
        .send({
          currentPassword: 'not-it',
          newPassword: 'Ewa-Agoyin-77',
          confirmPassword: 'Ewa-Agoyin-77',
        })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
    });

    it('applies the password rules', async () => {
      const user = await createUser(prisma, { role: 'STUDENT', loginId: 'ASA/2020/777' });
      const cookie = await login(app, user.loginId, TEST_PASSWORD);
      const change = (newPassword: string, confirmPassword = newPassword) =>
        api(app, cookie)
          .post('/auth/change-password')
          .send({ currentPassword: TEST_PASSWORD, newPassword, confirmPassword });

      expect((await change('short1').expect(400)).body.error.code).toBe('VALIDATION_FAILED');
      expect((await change('password').expect(400)).body.error.code).toBe('VALIDATION_FAILED');
      expect(
        (await change('Ewa-Agoyin-77', 'Ewa-Agoyin-78').expect(400)).body.error.details[0].path,
      ).toEqual(['confirmPassword']);
      expect((await change('asa/2020/777').expect(400)).body.error.code).toBe('WEAK_PASSWORD');
      expect((await change(TEST_PASSWORD).expect(400)).body.error.code).toBe('WEAK_PASSWORD');
    });
  });
});
