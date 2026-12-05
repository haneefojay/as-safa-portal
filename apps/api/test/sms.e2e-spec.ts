import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { JobQueue } from '../src/infra/queue/job-queue.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { type FakeSmsProvider } from '../src/modules/sms/providers/fake-sms.provider';
import { SMS_PROVIDER } from '../src/modules/sms/providers/sms-provider';
import { SmsSendService } from '../src/modules/sms/sms-send.service';
import { type OutboxRow, SmsService } from '../src/modules/sms/sms.service';
import { WorkerModule } from '../src/worker/worker.module';
import { createTestApp } from './utils/create-test-app';
import {
  createSession,
  createClass,
  createStudentUser,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const PHONE = '+2348031234567';

describe('SMS core (BE-6.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let worker: TestingModule;
  let fake: FakeSmsProvider;
  let sms: SmsService;
  let adminCookie: string;
  let teacherCookie: string;
  let enrollmentId: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
    fake = worker.get<FakeSmsProvider>(SMS_PROVIDER);
    sms = app.get(SmsService);
  }, 60_000);

  afterAll(async () => {
    await worker.close();
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    fake.reset();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    const session = await createSession(prisma, { current: true });
    const schoolClass = await createClass(prisma);
    const student = await createStudentUser(prisma, { firstName: 'Amina', lastName: 'Yusuf' });
    enrollmentId = await enroll(prisma, {
      studentId: student.studentId,
      sessionId: session.id,
      classId: schoolClass.id,
    });
  });

  const resultsRow = (overrides: Partial<OutboxRow> = {}): OutboxRow => ({
    kind: 'RESULTS_LINK',
    sourceId: randomUUID(),
    enrollmentId,
    dedupeKey: `results:${randomUUID()}:1:${enrollmentId}`,
    phone: PHONE,
    message: `Amina's First Term results are ready: http://localhost:3000/r/${TOKEN}`,
    ...overrides,
  });

  /** Writes rows the way a business transaction does; nothing is queued. */
  const write = (rows: OutboxRow[]) => prisma.$transaction((tx) => sms.createOutboxRows(tx, rows));

  async function waitForStatus(id: string, status: string, timeoutMs = 10_000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const row = await prisma.smsLog.findUniqueOrThrow({ where: { id } });
      if (row.status === status) return row;
      if (Date.now() > deadline) throw new Error(`SMS ${id} is ${row.status}, not ${status}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  describe('outbox and worker', () => {
    it('writes PENDING rows with segments and skips an existing dedupeKey', async () => {
      const row = resultsRow();
      const [id] = await write([row]);
      const stored = await prisma.smsLog.findUniqueOrThrow({ where: { id } });
      expect(stored).toMatchObject({ status: 'PENDING', segments: 1, attempts: 0 });

      await prisma.smsLog.update({ where: { id }, data: { status: 'SENT' } });
      expect(await write([row])).toEqual([]);
      expect(await prisma.smsLog.count()).toBe(1);
    });

    it('sends once when the same row is enqueued twice', async () => {
      const [id] = await write([resultsRow()]);
      await sms.enqueue([id!]);
      await sms.enqueue([id!]);
      const sent = await waitForStatus(id!, 'SENT');
      expect(sent.attempts).toBe(1);
      expect(sent.providerMessageId).toMatch(/^fake-/);
      expect(sent.sentAt).not.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(fake.inbox.filter((m) => m.ref === id)).toHaveLength(1);
      expect(fake.inbox[0]).toMatchObject({ to: PHONE });
    });

    it('recovery re-sends a row left QUEUED by a crashed worker, once', async () => {
      const [id] = await write([resultsRow()]);
      // As after a crash: marked QUEUED long ago, but its job is gone.
      await prisma.smsLog.update({
        where: { id },
        data: { status: 'QUEUED', queuedAt: new Date(Date.now() - 20 * 60 * 1000) },
      });
      const result = await sms.recoverStuck();
      expect(result).toEqual({ checked: 1, requeued: 1 });
      await waitForStatus(id!, 'SENT');
      expect(await sms.recoverStuck()).toEqual({ checked: 0, requeued: 0 });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(fake.inbox).toHaveLength(1);
    });

    it('recovery queues rows left PENDING after a failed enqueue, and ignores fresh ones', async () => {
      const [old, fresh] = await write([resultsRow(), resultsRow()]);
      await prisma.smsLog.update({
        where: { id: old },
        data: { createdAt: new Date(Date.now() - 3 * 60 * 1000) },
      });
      expect(await sms.recoverStuck()).toEqual({ checked: 1, requeued: 1 });
      await waitForStatus(old!, 'SENT');
      expect((await prisma.smsLog.findUniqueOrThrow({ where: { id: fresh } })).status).toBe(
        'PENDING',
      );
    });

    it('a job whose row is no longer PENDING or QUEUED sends nothing', async () => {
      const sender = worker.get(SmsSendService);
      const [id] = await write([resultsRow()]);
      await prisma.smsLog.update({ where: { id }, data: { status: 'SENT' } });
      expect(await sender.send(id!, 0, 5)).toBe('SKIPPED');
      expect(fake.inbox).toHaveLength(0);
    });

    it('retries a temporary failure, then sends', async () => {
      const sender = worker.get(SmsSendService);
      const [id] = await write([resultsRow()]);
      fake.failNext(1);
      await expect(sender.send(id!, 0, 5)).rejects.toThrow('temporarily unavailable');
      const failedOnce = await prisma.smsLog.findUniqueOrThrow({ where: { id } });
      expect(failedOnce).toMatchObject({ status: 'PENDING', attempts: 1 });
      expect(failedOnce.lastError).toContain('temporarily unavailable');

      expect(await sender.send(id!, 1, 5)).toBe('SENT');
      expect(await prisma.smsLog.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'SENT',
        attempts: 2,
        lastError: null,
      });
    });

    it('marks a row FAILED after the last attempt', async () => {
      const sender = worker.get(SmsSendService);
      const [id] = await write([resultsRow()]);
      fake.failNext(1);
      expect(await sender.send(id!, 4, 5)).toBe('FAILED');
      const row = await prisma.smsLog.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('FAILED');
      expect(row.failedAt).not.toBeNull();
    });

    it('marks a permanent failure UNDELIVERABLE without a retry', async () => {
      const [id] = await write([resultsRow()]);
      fake.failNext(1, true);
      await sms.enqueue([id!]);
      const row = await waitForStatus(id!, 'UNDELIVERABLE');
      expect(row.attempts).toBe(1);
      expect(row.lastError).toContain('rejected');
      const job = await app.get(JobQueue).queue('sms').getJob(id!);
      expect(await job?.getState()).toBe('completed');
    });
  });

  describe('GET /sms-logs and summary', () => {
    it('masks the phone and the results token, and names the student', async () => {
      const sourceId = randomUUID();
      await write([
        resultsRow({ sourceId }),
        {
          kind: 'ANNOUNCEMENT',
          sourceId: randomUUID(),
          dedupeKey: `announcement:${randomUUID()}:+2348099999999`,
          phone: '+2348099999999',
          message: 'PTA meeting on Friday at 4pm.',
        },
      ]);
      const res = await api(app, adminCookie).get('/sms-logs').expect(200);
      expect(res.body.total).toBe(2);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain(PHONE);
      expect(text).not.toContain('+2348099999999');
      const results = (res.body.items as { kind: string }[]).find((i) => i.kind === 'RESULTS_LINK');
      expect(results).toMatchObject({
        phone: '+234803****567',
        message: "Amina's First Term results are ready: http://localhost:3000/r/•••",
        studentName: 'Yusuf Amina',
        enrollmentId,
        // No publication behind this made-up source id.
        classId: null,
        termId: null,
        status: 'PENDING',
      });
      const announcement = (res.body.items as { kind: string }[]).find(
        (i) => i.kind === 'ANNOUNCEMENT',
      );
      expect(announcement).toMatchObject({
        message: 'PTA meeting on Friday at 4pm.',
        studentName: null,
        enrollmentId: null,
      });

      const filtered = await api(app, adminCookie)
        .get(`/sms-logs?kind=RESULTS_LINK&sourceId=${sourceId}&status=PENDING`)
        .expect(200);
      expect(filtered.body.total).toBe(1);
      const none = await api(app, adminCookie).get('/sms-logs?status=SENT').expect(200);
      expect(none.body.total).toBe(0);
    });

    it('counts by status for one source', async () => {
      const sourceId = randomUUID();
      const ids = await write([resultsRow({ sourceId }), resultsRow({ sourceId }), resultsRow()]);
      await prisma.smsLog.update({ where: { id: ids[0] }, data: { status: 'FAILED' } });
      const res = await api(app, adminCookie)
        .get(`/sms-logs/summary?kind=RESULTS_LINK&sourceId=${sourceId}`)
        .expect(200);
      expect(res.body).toEqual({
        pending: 1,
        queued: 0,
        sent: 0,
        delivered: 0,
        failed: 1,
        undeliverable: 0,
        total: 2,
      });
    });

    it('is for Admins only', async () => {
      await api(app, teacherCookie).get('/sms-logs').expect(403);
      await api(app, teacherCookie).get('/sms/balance').expect(403);
      await api(app).get('/sms-logs').expect(401);
    });
  });

  describe('retry', () => {
    it('announcement texts are retried by the Super Admin only (Q11)', async () => {
      const sourceId = randomUUID();
      const [id] = await write([
        {
          kind: 'ANNOUNCEMENT',
          sourceId,
          enrollmentId: null,
          dedupeKey: `announcement:${sourceId}:${PHONE}`,
          phone: PHONE,
          message: 'PTA meeting on Saturday at 10am.',
        },
      ]);
      await prisma.smsLog.update({ where: { id }, data: { status: 'FAILED', attempts: 5 } });

      const refused = await api(app, adminCookie).post(`/sms-logs/${id}/retry`).expect(403);
      expect(refused.body.error.message).toBe('Only the Super Admin can send announcements.');
      await api(app, adminCookie)
        .post('/sms-logs/retry-failed')
        .send({ kind: 'ANNOUNCEMENT', sourceId })
        .expect(403);
      expect((await prisma.smsLog.findUniqueOrThrow({ where: { id } })).status).toBe('FAILED');

      const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
      const superCookie = await login(app, superAdmin.loginId, superAdmin.password);
      await api(app, superCookie)
        .post('/sms-logs/retry-failed')
        .send({ kind: 'ANNOUNCEMENT', sourceId })
        .expect(200, { requeued: 1 });
      await waitForStatus(id!, 'SENT');
    });

    it('re-queues a FAILED row and sends it', async () => {
      const [id] = await write([resultsRow()]);
      await prisma.smsLog.update({
        where: { id },
        data: { status: 'FAILED', failedAt: new Date(), attempts: 5 },
      });
      const res = await api(app, adminCookie).post(`/sms-logs/${id}/retry`).expect(200);
      expect(['QUEUED', 'SENT']).toContain(res.body.status);
      await waitForStatus(id!, 'SENT');
      expect(fake.inbox).toHaveLength(1);
    });

    it('refuses UNDELIVERABLE (correct the number and resend the link) and SENT rows', async () => {
      const [undeliverable, sent] = await write([resultsRow(), resultsRow()]);
      await prisma.smsLog.update({
        where: { id: undeliverable },
        data: { status: 'UNDELIVERABLE' },
      });
      await prisma.smsLog.update({ where: { id: sent }, data: { status: 'SENT' } });
      const res = await api(app, adminCookie).post(`/sms-logs/${undeliverable}/retry`).expect(409);
      expect(res.body.error.code).toBe('SMS_NOT_RETRYABLE');
      expect(res.body.error.message).toContain('resend the results link');
      await api(app, adminCookie).post(`/sms-logs/${sent}/retry`).expect(409);
      await api(app, adminCookie).post(`/sms-logs/${randomUUID()}/retry`).expect(404);
    });

    it('re-queues every FAILED row of one source', async () => {
      const sourceId = randomUUID();
      const [a, b, c] = await write([
        resultsRow({ sourceId }),
        resultsRow({ sourceId }),
        resultsRow({ sourceId }),
      ]);
      await prisma.smsLog.updateMany({
        where: { id: { in: [a!, b!] } },
        data: { status: 'FAILED' },
      });
      await prisma.smsLog.update({ where: { id: c }, data: { status: 'UNDELIVERABLE' } });
      const res = await api(app, adminCookie)
        .post('/sms-logs/retry-failed')
        .send({ kind: 'RESULTS_LINK', sourceId })
        .expect(200);
      expect(res.body).toEqual({ requeued: 2 });
      await waitForStatus(a!, 'SENT');
      await waitForStatus(b!, 'SENT');
      expect((await prisma.smsLog.findUniqueOrThrow({ where: { id: c } })).status).toBe(
        'UNDELIVERABLE',
      );
    });
  });

  describe('delivery reports and balance', () => {
    const webhook = (provider: string, secret: string) =>
      request(app.getHttpServer()).post(`/api/v1/public/sms/delivery/${provider}/${secret}`);

    it('moves SENT rows to DELIVERED or UNDELIVERABLE, with no session or CSRF header', async () => {
      const [a, b] = await write([resultsRow(), resultsRow()]);
      await prisma.smsLog.update({
        where: { id: a },
        data: { status: 'SENT', providerMessageId: 'p-1' },
      });
      await prisma.smsLog.update({
        where: { id: b },
        data: { status: 'SENT', providerMessageId: 'p-2' },
      });
      const res = await webhook('fake', 'test-sms-webhook-secret')
        .send({
          reports: [
            { providerMessageId: 'p-1', status: 'DELIVERED' },
            { providerMessageId: 'p-2', status: 'UNDELIVERABLE', error: 'Absent subscriber' },
            { providerMessageId: 'unknown', status: 'DELIVERED' },
          ],
        })
        .expect(200);
      expect(res.body).toEqual({ updated: 2 });
      expect(await prisma.smsLog.findUniqueOrThrow({ where: { id: a } })).toMatchObject({
        status: 'DELIVERED',
      });
      expect(await prisma.smsLog.findUniqueOrThrow({ where: { id: b } })).toMatchObject({
        status: 'UNDELIVERABLE',
        lastError: 'Absent subscriber',
      });
      // A late report does not move a row backwards.
      await webhook('fake', 'test-sms-webhook-secret')
        .send({ reports: [{ providerMessageId: 'p-1', status: 'UNDELIVERABLE' }] })
        .expect(200, { updated: 0 });
    });

    it('answers 404 for a wrong secret or provider, and 400 for an unreadable body', async () => {
      const body = { reports: [] };
      const wrong = await webhook('fake', 'wrong-secret').send(body).expect(404);
      const other = await webhook('termii', 'test-sms-webhook-secret').send(body).expect(404);
      expect(wrong.body.error.code).toBe('NOT_FOUND');
      expect(other.body.error).toEqual({
        ...wrong.body.error,
        requestId: other.body.error.requestId,
      });
      await webhook('fake', 'test-sms-webhook-secret').send({ nope: true }).expect(400);
    });

    it('reports no balance for the Fake provider', async () => {
      await api(app, adminCookie).get('/sms/balance').expect(200, { balance: null });
    });
  });
});
