import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { publicReportCardSchema } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { ParentLinkService } from '../src/modules/parent-links/parent-link.service';
import { createTestApp } from './utils/create-test-app';
import { createSession, createUser, type TestUser } from './utils/fixtures';
import { api, binary, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';
import { type CompleteClass, createCompleteClass } from './utils/results';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe('parent results links (BE-6.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let links: ParentLinkService;
  let admin: TestUser;
  let adminCookie: string;
  let teacherCookie: string;
  let termId: string;
  let published: CompleteClass;
  let unpublished: CompleteClass;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    links = app.get(ParentLinkService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    termId = session.termIds[0];
    admin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    published = await createCompleteClass(prisma, {
      sessionId: session.id,
      termId,
      enteredBy: admin,
      size: 2,
      name: 'JSS2 A',
      firstNames: ['Amina', 'Bola'],
    });
    unpublished = await createCompleteClass(prisma, {
      sessionId: session.id,
      termId,
      enteredBy: admin,
      size: 1,
      name: 'JSS3 A',
      firstNames: ['Chidi'],
    });
    await publish(published.classId);
  });

  const publish = (classId: string) =>
    api(app, adminCookie)
      .post(`/classes/${classId}/terms/${termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);

  const tokenFor = (enrollmentId: string) =>
    prisma.$transaction(async (tx) => (await links.rotate(tx, enrollmentId, termId)).token);

  const open = (token: string, cookie?: string) => {
    const test = request(app.getHttpServer()).get(`/api/v1/public/results/${token}`);
    return cookie ? test.set('Cookie', cookie) : test;
  };

  const expectPrivateHeaders = (res: request.Response) => {
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  };

  describe('GET /public/results/:token', () => {
    it("shows only that student's published card, with no ids or Admission Number", async () => {
      const amina = published.students[0]!;
      const token = await tokenFor(amina.enrollmentId);
      const res = await open(token).expect(200);
      expectPrivateHeaders(res);
      const card = publicReportCardSchema.strict().parse(res.body);
      expect(card.student).toEqual({ surname: amina.lastName, otherNames: 'Amina' });
      expect(card.class).toEqual({ name: 'JSS2 A' });
      expect(card.term).toMatchObject({ name: 'First Term', sessionName: '2026/2027' });
      expect(card.subjects).toHaveLength(2);
      expect(card.summary.outOf).toBe(2);

      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(UUID);
      expect(text).not.toContain(amina.admissionNumber);
      expect(text).not.toContain(amina.parentPhone);
      for (const other of [published.students[1]!, unpublished.students[0]!]) {
        expect(text).not.toContain(other.lastName);
        expect(text).not.toContain(other.firstName);
      }
    });

    it('answers the same 404 for unknown, malformed, revoked and unpublished tokens', async () => {
      const amina = published.students[0]!;
      const revoked = await tokenFor(amina.enrollmentId);
      await tokenFor(amina.enrollmentId); // rotates: the first token is revoked
      const notPublished = await tokenFor(unpublished.students[0]!.enrollmentId);
      const responses = await Promise.all(
        ['A'.repeat(22), 'not-a-token', revoked, notPublished].map((t) => open(t).expect(404)),
      );
      const bodies = responses.map((r) => {
        expectPrivateHeaders(r);
        const { requestId: _requestId, ...error } = r.body.error as Record<string, unknown>;
        return error;
      });
      expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
      expect(bodies[0]).toEqual({ code: 'NOT_FOUND', message: 'Not found.' });
    });

    it('stops working when the class is unpublished and works again after republishing', async () => {
      const token = await tokenFor(published.students[1]!.enrollmentId);
      await open(token).expect(200);
      await api(app, adminCookie)
        .post(`/classes/${published.classId}/terms/${termId}/unpublish`)
        .send({ reason: 'A score was entered wrongly.' })
        .expect(200);
      await open(token).expect(404);
      await publish(published.classId);
      const res = await open(token).expect(200);
      expect(res.body.student.otherNames).toBe('Bola');
    });

    it('a rotated token replaces the old one', async () => {
      const amina = published.students[0]!;
      const old = await tokenFor(amina.enrollmentId);
      const fresh = await tokenFor(amina.enrollmentId);
      await open(old).expect(404);
      await open(fresh).expect(200);
      expect(
        await prisma.parentLink.count({
          where: { enrollmentId: amina.enrollmentId, revokedAt: null },
        }),
      ).toBe(1);
    });

    it('counts views without slowing the response', async () => {
      const amina = published.students[0]!;
      const token = await tokenFor(amina.enrollmentId);
      await open(token).expect(200);
      await open(token).expect(200);
      const deadline = Date.now() + 5000;
      let link;
      do {
        link = await prisma.parentLink.findFirstOrThrow({
          where: { enrollmentId: amina.enrollmentId, revokedAt: null },
        });
        if (link.viewCount === 2) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      } while (Date.now() < deadline);
      expect(link.viewCount).toBe(2);
      expect(link.lastViewedAt).not.toBeNull();
    });

    it('allows 30 requests a minute per IP, then 429', async () => {
      const token = await tokenFor(published.students[0]!.enrollmentId);
      for (let i = 0; i < 30; i += 1) {
        await open(i % 2 ? token : 'B'.repeat(22)).expect(i % 2 ? 200 : 404);
      }
      const limited = await open(token).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expectPrivateHeaders(limited);
    });
  });

  describe('GET /public/results/:token/pdf', () => {
    it('downloads the published report card', async () => {
      const token = await tokenFor(published.students[0]!.enrollmentId);
      const res = await request(app.getHttpServer())
        .get(`/api/v1/public/results/${token}/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expectPrivateHeaders(res);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename=".+\.pdf"$/);
      expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('is 404 for a token that does not resolve', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/public/results/${'C'.repeat(22)}/pdf`)
        .expect(404);
    });
  });

  describe('Admission Number check (Q19)', () => {
    const verify = (token: string, admissionNumber: string) =>
      api(app).post(`/public/results/${token}/verify`).send({ admissionNumber });

    const switchOn = () =>
      prisma.schoolSetting.create({
        data: { key: 'parentLink.requireAdmissionNumber', value: true },
      });

    it('is not available while switched off', async () => {
      const token = await tokenFor(published.students[0]!.enrollmentId);
      await verify(token, published.students[0]!.admissionNumber).expect(404);
      await open(token).expect(200);
    });

    it('asks for the Admission Number, then unlocks that link for this browser', async () => {
      await switchOn();
      const amina = published.students[0]!;
      const token = await tokenFor(amina.enrollmentId);
      const otherToken = await tokenFor(published.students[1]!.enrollmentId);
      const locked = await open(token).expect(401);
      expect(locked.body.error.code).toBe('ADMISSION_NUMBER_REQUIRED');
      expectPrivateHeaders(locked);
      // A bad token is still a plain 404.
      await open('D'.repeat(22)).expect(404);
      await verify('D'.repeat(22), amina.admissionNumber).expect(404);

      const res = await verify(token, amina.admissionNumber.toLowerCase()).expect(204);
      const setCookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
      expect(setCookie).toMatch(/^asafa_plv=[A-Za-z0-9_-]{32}; Max-Age=1800; /);
      expect(setCookie).toContain('HttpOnly');
      const cookie = setCookie.split(';')[0]!;
      await open(token, cookie).expect(200);
      // The cookie unlocks only the link it was given for.
      await open(otherToken, cookie).expect(401);
      await open(token, 'asafa_plv=forged-value-forged-value-forged-va').expect(401);
    });

    it('allows 3 wrong Admission Numbers per link in 10 minutes, then 429', async () => {
      await switchOn();
      const amina = published.students[0]!;
      const token = await tokenFor(amina.enrollmentId);
      for (let i = 0; i < 3; i += 1) {
        const res = await verify(token, 'ASA/WRONG/1').expect(400);
        expect(res.body.error.details[0].path).toEqual(['admissionNumber']);
      }
      const limited = await verify(token, amina.admissionNumber).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('POST /enrollments/:enrollmentId/terms/:termId/parent-link/resend', () => {
    const resend = (
      enrollmentId: string,
      key: string | null = randomUUID(),
      cookie = adminCookie,
    ) => {
      const test = api(app, cookie).post(
        `/enrollments/${enrollmentId}/terms/${termId}/parent-link/resend`,
      );
      return key ? test.set('Idempotency-Key', key) : test;
    };

    it('rotates the link and writes one text to the current parent phone', async () => {
      const amina = published.students[0]!;
      const old = await tokenFor(amina.enrollmentId);
      await prisma.student.update({
        where: { id: amina.studentId },
        data: { parentPhone: '+2349098765432' },
      });
      const key = randomUUID();
      const res = await resend(amina.enrollmentId, key).expect(200);
      expect(res.body).toMatchObject({
        kind: 'RESULTS_LINK',
        studentName: `${amina.lastName} Amina`,
        phone: '+234909****432',
        segments: 1,
      });
      expect(['PENDING', 'QUEUED']).toContain(res.body.status);
      expect(res.body.message).toBe(
        "Amina's First Term results are ready: http://localhost:3000/r/•••",
      );

      await open(old).expect(404);
      const row = await prisma.smsLog.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.phone).toBe('+2349098765432');
      const token = /\/r\/([0-9A-Za-z]{22})$/.exec(row.message)?.[1];
      expect(token).toBeDefined();
      await open(token!).expect(200);
      expect(row.dedupeKey).toMatch(
        new RegExp(`^results:[0-9a-f-]{36}:1:${amina.enrollmentId}:resend:[0-9a-f-]{36}$`),
      );

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'parentLink.resent' },
      });
      expect(audit.entityType).toBe('ParentLink');
      expect(audit.meta).toMatchObject({
        enrollmentId: amina.enrollmentId,
        termId,
        version: 1,
        phone: '+234909****432',
      });
      expect(JSON.stringify(audit)).not.toContain(token!);

      // A retry with the same key replays: no second text, no second rotation.
      const replay = await resend(amina.enrollmentId, key).expect(200);
      expect(replay.body.id).toBe(res.body.id);
      expect(await prisma.smsLog.count()).toBe(1);
      await open(token!).expect(200);

      // A new request sends a new link.
      await resend(amina.enrollmentId).expect(200);
      expect(await prisma.smsLog.count()).toBe(2);
      await open(token!).expect(404);
    });

    it('refuses unpublished results, invalid phones, unknown enrollments and non-Admins', async () => {
      const unpublishedRes = await resend(unpublished.students[0]!.enrollmentId).expect(409);
      expect(unpublishedRes.body.error.code).toBe('NOT_PUBLISHED');

      const amina = published.students[0]!;
      await prisma.student.update({
        where: { id: amina.studentId },
        data: { parentPhone: '+441234567890' },
      });
      const phoneRes = await resend(amina.enrollmentId).expect(409);
      expect(phoneRes.body.error.code).toBe('NO_VALID_PHONE');

      await resend(randomUUID()).expect(404);
      const noKey = await resend(published.students[1]!.enrollmentId, null).expect(400);
      expect(noKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
      await resend(published.students[1]!.enrollmentId, randomUUID(), teacherCookie).expect(403);
      expect(await prisma.smsLog.count()).toBe(0);
    });
  });
});
