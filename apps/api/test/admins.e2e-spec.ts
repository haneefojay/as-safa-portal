import { type NestExpressApplication } from '@nestjs/platform-express';
import { isWellFormedGeneratedPassword } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createUser, type TestUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('admins (BE-1.3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let superAdmin: TestUser;
  let cookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN', loginId: 'superadmin' });
    cookie = await login(app, superAdmin.loginId, superAdmin.password);
  });

  afterAll(async () => {
    await app.close();
  });

  const createAdmin = (username: string, displayName = 'Mrs Bello') =>
    api(app, cookie).post('/admins').send({ username, displayName });

  it('creates an Admin and shows the temporary password once; it logs in and must change it', async () => {
    const res = await createAdmin('mrs.bello').expect(201);
    expect(res.body.admin).toMatchObject({
      username: 'MRS.BELLO',
      displayName: 'Mrs Bello',
      status: 'ACTIVE',
      mustChangePassword: true,
    });
    const { temporaryPassword } = res.body as { temporaryPassword: string };
    expect(isWellFormedGeneratedPassword(temporaryPassword)).toBe(true);

    const list = await api(app, cookie).get('/admins').expect(200);
    expect(list.body.total).toBe(1);
    expect(JSON.stringify(list.body)).not.toContain(temporaryPassword);
    expect(JSON.stringify(list.body)).not.toMatch(/passwordHash/);

    const adminCookie = await login(app, 'mrs.bello', temporaryPassword);
    const blocked = await api(app, adminCookie).get('/audit-logs').expect(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'admin.created' } });
    expect(audit).toMatchObject({ actorUserId: superAdmin.id, entityId: res.body.admin.id });
    expect(JSON.stringify(audit)).not.toContain(temporaryPassword);
  });

  it('validates the username', async () => {
    const res = await createAdmin('no').expect(400);
    expect(res.body.error.details[0].path).toEqual(['username']);
    await createAdmin('bad name!').expect(400);
    await createAdmin('08031234567').expect(400);
  });

  it('rejects a username already used as any Login ID (409)', async () => {
    await createUser(prisma, { role: 'STUDENT', loginId: 'ADEOLA' });
    const res = await createAdmin('adeola').expect(409);
    expect(res.body.error).toMatchObject({
      code: 'DUPLICATE_FIELD',
      details: [{ path: ['username'] }],
    });
  });

  it('allows at most 3 active Admins (409 ADMIN_LIMIT_REACHED)', async () => {
    for (const name of ['admin.one', 'admin.two', 'admin.three'])
      await createAdmin(name).expect(201);
    const res = await createAdmin('admin.four').expect(409);
    expect(res.body.error.code).toBe('ADMIN_LIMIT_REACHED');

    const { body } = await api(app, cookie).get('/admins').expect(200);
    const first = (body.items as { id: string }[])[0]?.id ?? '';
    await api(app, cookie).post(`/admins/${first}/revoke`).expect(200);
    await createAdmin('admin.four').expect(201);
    // Restoring the revoked one would make four.
    const restore = await api(app, cookie).post(`/admins/${first}/restore`).expect(409);
    expect(restore.body.error.code).toBe('ADMIN_LIMIT_REACHED');
  });

  it('updates the display name (audited)', async () => {
    const { body } = await createAdmin('mrs.bello').expect(201);
    const res = await api(app, cookie)
      .patch(`/admins/${body.admin.id}`)
      .send({ displayName: 'Mrs A. Bello' })
      .expect(200);
    expect(res.body.displayName).toBe('Mrs A. Bello');
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'admin.updated' } });
    expect(audit).toMatchObject({
      before: { displayName: 'Mrs Bello' },
      after: { displayName: 'Mrs A. Bello' },
    });
  });

  it('resets a password: new one works, old sessions end, change is forced', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const adminCookie = await login(app, admin.loginId, admin.password);
    const res = await api(app, cookie).post(`/admins/${admin.id}/reset-password`).expect(200);
    const { temporaryPassword } = res.body as { temporaryPassword: string };
    expect(isWellFormedGeneratedPassword(temporaryPassword)).toBe(true);

    await api(app, adminCookie).get('/auth/me').expect(401);
    const fresh = await login(app, admin.loginId, temporaryPassword);
    const me = await api(app, fresh).get('/auth/me').expect(200);
    expect(me.body.user.mustChangePassword).toBe(true);
    expect(
      await prisma.auditLog.count({ where: { action: 'user.password.reset', entityId: admin.id } }),
    ).toBe(1);
  });

  it('revoke ends an active session immediately; restore issues a new password', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const adminCookie = await login(app, admin.loginId, admin.password);
    await api(app, adminCookie).get('/audit-logs').expect(200);

    const revoked = await api(app, cookie).post(`/admins/${admin.id}/revoke`).expect(200);
    expect(revoked.body.status).toBe('REVOKED');
    await api(app, adminCookie).get('/audit-logs').expect(401);
    await api(app)
      .post('/auth/login')
      .send({ loginId: admin.loginId, password: admin.password })
      .expect(401);
    expect(await prisma.auditLog.count({ where: { action: 'admin.revoked' } })).toBe(1);

    const restored = await api(app, cookie).post(`/admins/${admin.id}/restore`).expect(200);
    expect(restored.body.admin).toMatchObject({ status: 'ACTIVE', mustChangePassword: true });
    await api(app)
      .post('/auth/login')
      .send({ loginId: admin.loginId, password: admin.password })
      .expect(401);
    await login(app, admin.loginId, restored.body.temporaryPassword as string);
    expect(await prisma.auditLog.count({ where: { action: 'user.restored' } })).toBe(1);
  });

  it('the Super Admin cannot revoke themself', async () => {
    const res = await api(app, cookie).post(`/admins/${superAdmin.id}/revoke`).expect(409);
    expect(res.body.error.code).toBe('CANNOT_REVOKE_SELF');
  });

  it('returns 404 for a user who is not an Admin, and 400 for a malformed ID', async () => {
    const teacher = await createUser(prisma, { role: 'TEACHER' });
    await api(app, cookie).post(`/admins/${teacher.id}/reset-password`).expect(404);
    await api(app, cookie)
      .patch(`/admins/${teacher.id}`)
      .send({ displayName: 'Hacked' })
      .expect(404);
    await api(app, cookie).post('/admins/not-a-uuid/revoke').expect(400);
  });

  it('is for the Super Admin only', async () => {
    for (const role of ['ADMIN', 'TEACHER', 'STUDENT'] as const) {
      const user = await createUser(prisma, { role });
      const userCookie = await login(app, user.loginId, user.password);
      await api(app, userCookie).get('/admins').expect(403);
      await api(app, userCookie)
        .post('/admins')
        .send({ username: 'sneaky', displayName: 'Sneaky' })
        .expect(403);
    }
    expect(await prisma.user.count({ where: { loginId: 'SNEAKY' } })).toBe(0);
  });
});
