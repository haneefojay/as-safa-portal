import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModule } from '@nestjs/testing';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { type FakeSmsProvider } from '../src/modules/sms/providers/fake-sms.provider';
import { SMS_PROVIDER } from '../src/modules/sms/providers/sms-provider';
import { WorkerModule } from '../src/worker/worker.module';
import { createTestApp } from './utils/create-test-app';
import {
  createClass,
  createSession,
  createStudentUser,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const SIBLINGS = '+2348031111111';
const OTHER = '+2348032222222';

describe('announcements (BE-6.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let worker: TestingModule;
  let fake: FakeSmsProvider;
  let adminCookie: string;
  let superCookie: string;
  let teacherCookie: string;
  let sessionId: string;
  let classId: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
    fake = worker.get<FakeSmsProvider>(SMS_PROVIDER);
  }, 60_000);

  afterAll(async () => {
    await worker.close();
    await app.close();
  });

  const student = async (
    parentPhone: string,
    options: { status?: 'ACTIVE' | 'WITHDRAWN'; session?: string | null } = {},
  ) => {
    const user = await createStudentUser(prisma, { parentPhone, status: options.status });
    if (options.session !== null) {
      await enroll(prisma, {
        studentId: user.studentId,
        sessionId: options.session ?? sessionId,
        classId,
      });
    }
    return user;
  };

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    fake.reset();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    superCookie = await login(app, superAdmin.loginId, superAdmin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    sessionId = (await createSession(prisma, { current: true })).id;
    classId = (await createClass(prisma)).id;
    // Two siblings share a parent phone (stored as typed, so the dedupe is on E.164).
    await student(SIBLINGS);
    await student('0803 111 1111');
    await student(OTHER);
    // Not texted: withdrawn, not enrolled this session, and an invalid phone.
    await student('+2348033333333', { status: 'WITHDRAWN' });
    await student('+2348034444444', { session: null });
    const past = await createSession(prisma, { startYear: 2025 });
    await student('+2348035555555', { session: past.id });
    await student('+441234567890');
  });

  // Only the Super Admin previews and sends (Q11); Admins read the history.
  const preview = (message: string) =>
    api(app, superCookie)
      .post('/announcements/preview')
      .send({ message, audience: { type: 'ALL' } });
  const send = (
    body: { message: string; confirmRecipients?: number; allowRepeat?: boolean },
    key: string = randomUUID(),
  ) =>
    api(app, superCookie)
      .post('/announcements')
      .set('Idempotency-Key', key)
      .send({ audience: { type: 'ALL' }, confirmRecipients: 2, ...body });

  describe('preview', () => {
    it('counts distinct parent phones of active students this session', async () => {
      const res = await preview('School resumes on Monday 5 January.').expect(200);
      expect(res.body).toEqual({
        gsmSafeMessage: 'School resumes on Monday 5 January.',
        characters: 35,
        encoding: 'GSM7',
        segments: 1,
        recipients: 2,
        estimatedUnits: 2,
        replacedCharacters: [],
      });
    });

    it('shows the GSM-safe text, replaced characters, and units = segments × recipients', async () => {
      const message = `It’s the PTA meeting — ${'please come. '.repeat(14)}`.trim();
      const res = await preview(message).expect(200);
      expect(res.body.gsmSafeMessage).toMatch(/^It's the PTA meeting - please/);
      expect(res.body.replacedCharacters).toEqual(['’', '—']);
      expect(res.body).toMatchObject({ encoding: 'GSM7', segments: 2, estimatedUnits: 4 });
    });

    it('an emoji makes the text UCS-2', async () => {
      const res = await preview('Merry Christmas \u{1F384}').expect(200);
      expect(res.body).toMatchObject({ encoding: 'UCS2', segments: 1 });
    });

    it('rejects an empty message', async () => {
      const res = await preview('   ').expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  it('sends one text per distinct phone, audited without phones', async () => {
    const res = await send({ message: 'School resumes on Monday 5 January.' }).expect(201);
    expect(res.body).toMatchObject({
      message: 'School resumes on Monday 5 January.',
      audience: { type: 'ALL' },
      segments: 1,
      recipientCount: 2,
      status: 'SENDING',
      sms: { total: 2 },
    });
    const rows = await prisma.smsLog.findMany({ orderBy: { phone: 'asc' } });
    expect(rows.map((r) => [r.kind, r.sourceId, r.phone, r.dedupeKey])).toEqual([
      ['ANNOUNCEMENT', res.body.id, SIBLINGS, `announcement:${res.body.id}:${SIBLINGS}`],
      ['ANNOUNCEMENT', res.body.id, OTHER, `announcement:${res.body.id}:${OTHER}`],
    ]);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'announcement.sent' },
    });
    expect(audit).toMatchObject({
      entityType: 'Announcement',
      entityId: res.body.id,
      meta: { audience: { type: 'ALL' }, recipients: 2, segments: 1 },
    });
    expect(JSON.stringify(audit)).not.toMatch(/\+234/);

    // The worker sends them; the announcement is then DONE.
    const deadline = Date.now() + 10_000;
    while (fake.inbox.length < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(fake.inbox.map((m) => m.to).sort()).toEqual([SIBLINGS, OTHER].sort());
    const detail = await api(app, adminCookie).get(`/announcements/${res.body.id}`).expect(200);
    expect(detail.body).toMatchObject({ status: 'DONE', sms: { sent: 2, total: 2 } });
  });

  it('stores and sends the GSM-safe text', async () => {
    const res = await send({ message: 'Fees: “no” change…' }).expect(201);
    expect(res.body.message).toBe('Fees: "no" change...');
    const rows = await prisma.smsLog.findMany();
    expect(rows.every((r) => r.message === 'Fees: "no" change...')).toBe(true);
  });

  it('a retry with the same Idempotency-Key returns the same announcement and sends nothing new', async () => {
    const key = randomUUID();
    const first = await send({ message: 'Sports day is on Friday.' }, key).expect(201);
    const again = await send({ message: 'Sports day is on Friday.' }, key).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await prisma.announcement.count()).toBe(1);
    expect(await prisma.smsLog.count()).toBe(2);
    const reused = await send({ message: 'Another message.' }, key).expect(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('requires an Idempotency-Key', async () => {
    const res = await api(app, superCookie)
      .post('/announcements')
      .send({ message: 'Hello', audience: { type: 'ALL' }, confirmRecipients: 2 })
      .expect(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('refuses the same text within 10 minutes unless allowRepeat', async () => {
    await send({ message: 'Sports day is on Friday.' }).expect(201);
    // Same once made GSM-safe, so it is the same text.
    const repeat = await send({ message: 'Sports day is on Friday.  ' }).expect(409);
    expect(repeat.body.error.code).toBe('DUPLICATE_ANNOUNCEMENT');
    expect(await prisma.smsLog.count()).toBe(2);
    await send({ message: 'Sports day is on Friday.', allowRepeat: true }).expect(201);
    expect(await prisma.smsLog.count()).toBe(4);
    // Older than 10 minutes: allowed.
    await prisma.announcement.updateMany({
      data: { createdAt: new Date(Date.now() - 11 * 60_000) },
    });
    await send({ message: 'Sports day is on Friday.' }).expect(201);
  });

  it('409 RECIPIENTS_CHANGED when the count differs from the preview, writing nothing', async () => {
    const res = await send({ message: 'Hello parents.', confirmRecipients: 3 }).expect(409);
    expect(res.body.error.code).toBe('RECIPIENTS_CHANGED');
    expect(res.body.error.message).toContain('from 3 to 2');
    expect(await prisma.announcement.count()).toBe(0);
    expect(await prisma.smsLog.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'announcement.sent' } })).toBe(0);
  });

  it('409 NO_RECIPIENTS when no parent can be texted', async () => {
    await prisma.student.updateMany({ data: { status: 'GRADUATED' } });
    const res = await send({ message: 'Hello parents.', confirmRecipients: 0 }).expect(409);
    expect(res.body.error.code).toBe('NO_RECIPIENTS');
  });

  it('rejects a message over 4 SMS units', async () => {
    const res = await send({ message: 'a'.repeat(613) }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.announcement.count()).toBe(0);
  });

  it('lists announcements newest first with counts, and 404 for an unknown id', async () => {
    const a = await send({ message: 'First.' }).expect(201);
    const b = await send({ message: 'Second.' }).expect(201);
    const res = await api(app, adminCookie).get('/announcements').expect(200);
    expect(res.body).toMatchObject({ page: 1, total: 2 });
    const items = res.body.items as { id: string }[];
    expect(items.map((i) => i.id)).toEqual([b.body.id, a.body.id]);
    expect(res.body.items[0]).toMatchObject({
      recipientCount: 2,
      createdBy: { name: expect.any(String) },
      sms: { total: 2 },
    });
    await api(app, adminCookie).get(`/announcements/${randomUUID()}`).expect(404);
  });

  it('Admins read the history but cannot preview or send (Q11)', async () => {
    const sent = await send({ message: 'PTA meeting on Saturday at 10am.' }).expect(201);
    const admin = api(app, adminCookie);
    const refusedPreview = await admin
      .post('/announcements/preview')
      .send({ message: 'Hi', audience: { type: 'ALL' } })
      .expect(403);
    expect(refusedPreview.body.error.code).toBe('FORBIDDEN');
    await admin
      .post('/announcements')
      .set('Idempotency-Key', randomUUID())
      .send({ message: 'Hi', audience: { type: 'ALL' }, confirmRecipients: 2 })
      .expect(403);
    expect(await prisma.announcement.count()).toBe(1);
    const list = await admin.get('/announcements').expect(200);
    expect(list.body.items).toHaveLength(1);
    await admin.get(`/announcements/${sent.body.id}`).expect(200);
  });

  it('teachers cannot preview, send or read announcements (Q11)', async () => {
    const teacher = api(app, teacherCookie);
    await teacher
      .post('/announcements/preview')
      .send({ message: 'Hi', audience: { type: 'ALL' } })
      .expect(403);
    await teacher
      .post('/announcements')
      .set('Idempotency-Key', randomUUID())
      .send({ message: 'Hi', audience: { type: 'ALL' }, confirmRecipients: 2 })
      .expect(403);
    await teacher.get('/announcements').expect(403);
    await teacher.get(`/announcements/${randomUUID()}`).expect(403);
    expect(await prisma.smsLog.count()).toBe(0);
  });
});
