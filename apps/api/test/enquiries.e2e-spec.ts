import { type NestExpressApplication } from '@nestjs/platform-express';
import { ENQUIRY_RATE_LIMIT } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { IdempotencyService } from '../src/infra/idempotency/idempotency.service';
import { JobQueue } from '../src/infra/queue/job-queue.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { expireEnquiries } from '../src/modules/enquiries/enquiry-expiry';
import { SmsService } from '../src/modules/sms/sms.service';
import { MaintenanceProcessor } from '../src/worker/maintenance.processor';
import { createTestApp } from './utils/create-test-app';
import { createUser } from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const enquiry = {
  parentName: '  Mrs   Adaeze Okafor ',
  phone: '0803 123 4567',
  email: 'Adaeze@Example.com',
  childName: 'Chidi Okafor',
  classOfInterest: 'PRIMARY',
  message: 'Is there space in Primary 3 for the second term?',
};

describe('enquiries (BE-8.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let adminCookie: string;
  let teacherCookie: string;
  let ipCounter = 0;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
  });

  /** Each call comes from a new IP unless one is given (trust proxy is 1, as behind Nginx). */
  const send = (body: object, ip = `10.0.0.${(ipCounter += 1)}`) =>
    api(app).post('/public/enquiries').set('X-Forwarded-For', ip).send(body);

  it('stores a normalised enquiry, with the IP only as a keyed hash', async () => {
    const res = await send(enquiry, '41.58.1.2').expect(201);
    expect(res.body).toEqual({ received: true });

    const rows = await prisma.enquiry.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      parentName: 'Mrs Adaeze Okafor',
      phone: '+2348031234567',
      email: 'adaeze@example.com',
      childName: 'Chidi Okafor',
      classOfInterest: 'PRIMARY',
      status: 'NEW',
    });
    expect(rows[0]!.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows[0])).not.toContain('41.58.1.2');
  });

  it('accepts the optional fields left out', async () => {
    await send({ parentName: 'Mr Lawal', phone: '+2348091112222', message: 'Fees?' }).expect(201);
    const row = await prisma.enquiry.findFirstOrThrow();
    expect(row).toMatchObject({ email: null, childName: null, classOfInterest: null });
  });

  it('silently drops a filled honeypot with the same reply', async () => {
    const res = await send({ ...enquiry, website: 'http://spam.example' }).expect(201);
    expect(res.body).toEqual({ received: true });
    expect(await prisma.enquiry.count()).toBe(0);
  });

  it('allows 5 per IP per hour, then 429; other IPs are not affected', async () => {
    for (let i = 0; i < ENQUIRY_RATE_LIMIT; i += 1) await send(enquiry, '41.58.9.9').expect(201);
    const limited = await send(enquiry, '41.58.9.9').expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    // Bots filling the honeypot are counted too.
    await send({ ...enquiry, website: 'x' }, '41.58.9.9').expect(429);
    await send(enquiry, '41.58.9.10').expect(201);
    expect(await prisma.enquiry.count()).toBe(ENQUIRY_RATE_LIMIT + 1);
  });

  it('validates phone, email, level and message length', async () => {
    const res = await send({
      parentName: 'A',
      phone: '+44 20 7946 0958',
      email: 'not-an-email',
      classOfInterest: 'JSS1',
      message: 'x'.repeat(1001),
    }).expect(400);
    expect(
      pluck<string[]>(res.body.error.details, 'path')
        .map((path) => path[0])
        .sort(),
    ).toEqual(['classOfInterest', 'email', 'message', 'parentName', 'phone']);
    await send({ ...enquiry, message: 'x'.repeat(1000) }).expect(201);
  });

  it('Admins list (newest first, by status) and change the status, audited', async () => {
    await send({ ...enquiry, parentName: 'First Parent' }).expect(201);
    await send({ ...enquiry, parentName: 'Second Parent' }).expect(201);
    await prisma.enquiry.updateMany({
      where: { parentName: 'First Parent' },
      data: { createdAt: new Date(Date.now() - 60_000) },
    });

    const all = await api(app, adminCookie).get('/enquiries').expect(200);
    expect(all.body.total).toBe(2);
    expect(pluck(all.body.items, 'parentName')).toEqual(['Second Parent', 'First Parent']);
    expect(all.body.items[0]).not.toHaveProperty('ipHash');

    const id = all.body.items[1].id as string;
    const updated = await api(app, adminCookie)
      .patch(`/enquiries/${id}`)
      .send({ status: 'CONTACTED' })
      .expect(200);
    expect(updated.body.status).toBe('CONTACTED');

    const fresh = await api(app, adminCookie).get('/enquiries?status=NEW').expect(200);
    expect(fresh.body.total).toBe(1);

    const audit = await prisma.auditLog.findMany({ where: { entityId: id } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: 'enquiry.statusChanged',
      before: { status: 'NEW' },
      after: { status: 'CONTACTED' },
    });
    // The same status again is not a change.
    await api(app, adminCookie).patch(`/enquiries/${id}`).send({ status: 'CONTACTED' }).expect(200);
    expect(await prisma.auditLog.count({ where: { entityId: id } })).toBe(1);

    await api(app, adminCookie)
      .patch('/enquiries/00000000-0000-4000-8000-000000000000')
      .send({ status: 'CLOSED' })
      .expect(404);
  });

  it('teachers and the public cannot read enquiries', async () => {
    await api(app, teacherCookie).get('/enquiries').expect(403);
    await api(app).get('/enquiries').expect(401);
  });

  it('the maintenance job deletes enquiries older than 12 months only', async () => {
    await send({ ...enquiry, parentName: 'Old Parent' }).expect(201);
    await send({ ...enquiry, parentName: 'Recent Parent' }).expect(201);
    const now = new Date('2027-12-13T10:00:00Z');
    await prisma.enquiry.updateMany({
      where: { parentName: 'Old Parent' },
      data: { createdAt: new Date('2026-12-13T09:59:59Z') },
    });
    await prisma.enquiry.updateMany({
      where: { parentName: 'Recent Parent' },
      data: { createdAt: new Date('2026-12-13T10:00:01Z') },
    });
    expect(await expireEnquiries(prisma, now)).toEqual({ enquiries: 1 });
    expect((await prisma.enquiry.findMany()).map((e) => e.parentName)).toEqual(['Recent Parent']);

    // Wired into the maintenance queue (relative to the real clock: 13 months old).
    await prisma.enquiry.updateMany({
      data: { createdAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000) },
    });
    const processor = new MaintenanceProcessor(
      prisma,
      redis,
      app.get(JobQueue),
      app.get(IdempotencyService),
      app.get(FileStorage),
      app.get(SmsService),
    );
    expect(await processor.process({ name: 'enquiries.expire' })).toEqual({ enquiries: 1 });
    expect(await prisma.enquiry.count()).toBe(0);
  });
});
