import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import { DEFAULT_GRADE_BANDS, SETTING_DEFAULTS } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createTeacherUser, createUser, type TestUser } from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('settings, grade bands and public school (BE-4.1)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let adminCookie: string;
  let superCookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    admin = await createUser(prisma, { role: 'ADMIN' });
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    adminCookie = await login(app, admin.loginId, admin.password);
    superCookie = await login(app, superAdmin.loginId, superAdmin.password);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('settings', () => {
    it('returns the defaults when nothing is stored', async () => {
      const res = await api(app, adminCookie).get('/settings').expect(200);
      expect(res.body).toEqual(SETTING_DEFAULTS);
    });

    it('updates some keys, audits only real changes, and keeps the rest', async () => {
      const res = await api(app, adminCookie)
        .patch('/settings')
        .send({
          'reportCard.showPosition': false,
          'school.motto': 'Knowledge and Character',
          'reportCard.showGrade': true, // unchanged: no audit entry
        })
        .expect(200);
      expect(res.body['reportCard.showPosition']).toBe(false);
      expect(res.body['school.motto']).toBe('Knowledge and Character');
      expect(res.body['school.name']).toBe(SETTING_DEFAULTS['school.name']);

      const audit = await prisma.auditLog.findMany({ where: { action: 'settings.changed' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        actorUserId: admin.id,
        entityType: 'SchoolSetting',
        before: {
          'reportCard.showPosition': true,
          'school.motto': SETTING_DEFAULTS['school.motto'],
        },
        after: { 'reportCard.showPosition': false, 'school.motto': 'Knowledge and Character' },
      });

      // Same values again: nothing changes, no audit row.
      await api(app, adminCookie)
        .patch('/settings')
        .send({ 'reportCard.showPosition': false })
        .expect(200);
      expect(await prisma.auditLog.count({ where: { action: 'settings.changed' } })).toBe(1);
    });

    it('validates each key (400 with the key as the path)', async () => {
      const res = await api(app, adminCookie)
        .patch('/settings')
        .send({ 'reportCard.showPosition': 'yes', 'comments.bank': ['x'.repeat(201)] })
        .expect(400);
      const paths = (res.body.error.details as { path: unknown[] }[]).map((d) => d.path[0]);
      expect(paths).toEqual(expect.arrayContaining(['reportCard.showPosition', 'comments.bank']));
      await api(app, adminCookie).patch('/settings').send({}).expect(400);
      await api(app, adminCookie).patch('/settings').send({ unknownKey: true }).expect(400);
    });

    it('lets only the Super Admin change the Admin limit, and the limit is enforced', async () => {
      const refused = await api(app, adminCookie)
        .patch('/settings')
        .send({ 'limits.maxAdmins': 5 })
        .expect(403);
      expect(refused.body.error.details[0].path).toEqual(['limits.maxAdmins']);

      await api(app, superCookie).patch('/settings').send({ 'limits.maxAdmins': 1 }).expect(200);
      // One active Admin already exists, so the limit of 1 is reached.
      const full = await api(app, superCookie)
        .post('/admins')
        .send({ username: 'mrs.okafor', displayName: 'Mrs Okafor' })
        .expect(409);
      expect(full.body.error.code).toBe('ADMIN_LIMIT_REACHED');
    });

    it('teachers and students cannot read settings', async () => {
      const teacher = await createTeacherUser(prisma);
      const cookie = await login(app, teacher.loginId, teacher.password);
      await api(app, cookie).get('/settings').expect(403);
    });
  });

  describe('grade bands', () => {
    it('returns the Q8 defaults for every level, or one level', async () => {
      const all = await api(app, adminCookie).get('/grade-bands').expect(200);
      expect(all.body.items).toHaveLength(4);
      expect(all.body.items[0].bands).toEqual(DEFAULT_GRADE_BANDS);

      const teacher = await createTeacherUser(prisma);
      const cookie = await login(app, teacher.loginId, teacher.password);
      const one = await api(app, cookie).get('/grade-bands?level=SSS').expect(200);
      expect(one.body.items).toEqual([{ level: 'SSS', bands: DEFAULT_GRADE_BANDS }]);
    });

    it('replaces one level, sorted highest first, and audits before/after', async () => {
      const bands = [
        { minScore: 0, maxScore: 49, grade: 'f', remark: 'Fail' },
        { minScore: 50, maxScore: 100, grade: 'P', remark: 'Pass' },
      ];
      const res = await api(app, adminCookie)
        .put('/grade-bands')
        .send({ level: 'PRIMARY', bands })
        .expect(200);
      expect(pluck(res.body.bands, 'grade')).toEqual(['P', 'F']);

      const primary = await api(app, adminCookie).get('/grade-bands?level=PRIMARY').expect(200);
      expect(primary.body.items[0].bands).toHaveLength(2);
      const jss = await api(app, adminCookie).get('/grade-bands?level=JSS').expect(200);
      expect(jss.body.items[0].bands).toEqual(DEFAULT_GRADE_BANDS);

      const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityType: 'GradeBand' } });
      expect(audit).toMatchObject({ action: 'settings.changed', entityId: 'PRIMARY' });
      expect((audit.before as unknown[]).length).toBe(6);
    });

    it('rejects gaps, overlaps and bad ranges with the band path', async () => {
      const gap = await api(app, adminCookie)
        .put('/grade-bands')
        .send({
          level: 'JSS',
          bands: [
            { minScore: 0, maxScore: 39, grade: 'F', remark: 'Fail' },
            { minScore: 41, maxScore: 100, grade: 'P', remark: 'Pass' },
          ],
        })
        .expect(400);
      expect(gap.body.error.details[0]).toEqual({
        path: ['bands'],
        message: 'No grade covers 40.',
      });

      const overlap = await api(app, adminCookie)
        .put('/grade-bands')
        .send({
          level: 'JSS',
          bands: [
            { minScore: 0, maxScore: 40, grade: 'F', remark: 'Fail' },
            { minScore: 40, maxScore: 100, grade: 'P', remark: 'Pass' },
          ],
        })
        .expect(400);
      expect(overlap.body.error.details[0].path).toEqual(['bands', 1]);

      await api(app, adminCookie)
        .put('/grade-bands')
        .send({ level: 'JSS', bands: [{ minScore: 0, maxScore: 101, grade: 'A', remark: 'x' }] })
        .expect(400);
      expect(await prisma.gradeBand.count()).toBe(0);
    });

    it('teachers cannot change bands', async () => {
      const teacher = await createTeacherUser(prisma);
      const cookie = await login(app, teacher.loginId, teacher.password);
      await api(app, cookie)
        .put('/grade-bands')
        .send({ level: 'JSS', bands: DEFAULT_GRADE_BANDS })
        .expect(403);
    });
  });

  describe('public school and logo', () => {
    it('shows the school without a session', async () => {
      const res = await api(app).get('/public/school').expect(200);
      expect(res.body).toEqual({
        name: SETTING_DEFAULTS['school.name'],
        motto: SETTING_DEFAULTS['school.motto'],
        tagline: SETTING_DEFAULTS['school.tagline'],
        address: SETTING_DEFAULTS['school.address'],
        phone: null,
        logoUrl: null,
      });
    });

    it('uploads a logo, re-encodes it to PNG, serves it publicly and replaces it', async () => {
      const jpeg = await sharp({
        create: { width: 1200, height: 800, channels: 3, background: '#063' },
      })
        .jpeg()
        .toBuffer();
      const res = await api(app, adminCookie)
        .put('/settings/logo')
        .attach('logo', jpeg, { filename: 'crest.jpg', contentType: 'image/jpeg' })
        .expect(200);
      const logoUrl = res.body.logoUrl as string;
      expect(logoUrl).toMatch(/^\/api\/v1\/public\/files\/logo\/[0-9a-f-]{36}\.png$/);

      const file = await api(app).get(logoUrl.replace('/api/v1', '')).expect(200);
      expect(file.headers['content-type']).toBe('image/png');
      const meta = await sharp(file.body as Buffer).metadata();
      expect(meta.format).toBe('png');
      expect(meta.width).toBe(512);

      const again = await api(app, adminCookie)
        .put('/settings/logo')
        .attach('logo', jpeg, { filename: 'crest.jpg', contentType: 'image/jpeg' })
        .expect(200);
      expect(again.body.logoUrl).not.toBe(logoUrl);
      await api(app).get(logoUrl.replace('/api/v1', '')).expect(404);
      expect(await prisma.auditLog.count({ where: { entityId: 'school.logoKey' } })).toBe(2);
    });

    it('rejects a file that is not a PNG or JPEG, and unknown public files', async () => {
      const res = await api(app, adminCookie)
        .put('/settings/logo')
        .attach('logo', Buffer.from('<svg/>'), { filename: 'x.png', contentType: 'image/png' })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
      await api(app, adminCookie).put('/settings/logo').expect(400);
      await api(app).get('/public/files/logo/00000000-0000-4000-8000-000000000000.png').expect(404);
      await api(app).get('/public/files/logo/..%2F..%2Fsecret.png').expect(404);
    });
  });
});
