import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AuditAction } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { verifyPassword } from '../src/modules/auth/password-hashing';
import { createSuperAdmin, CreateSuperAdminError } from '../src/scripts/create-super-admin';
import { createTestApp } from './utils/create-test-app';
import { CSRF } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('create-super-admin (BE-9.5 go-live CLI)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a Super Admin who must change the generated password, audited', async () => {
    const created = await createSuperAdmin(prisma, {
      username: 'Umar.Azeez',
      displayName: 'Umar Abdul Azeez',
    });

    expect(created.username).toBe('UMAR.AZEEZ');
    expect(created.temporaryPassword).toMatch(/^[A-Za-z0-9]{6}$/);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: created.userId } });
    expect(user).toMatchObject({ role: 'SUPER_ADMIN', mustChangePassword: true, status: 'ACTIVE' });
    expect(await verifyPassword(user.passwordHash, created.temporaryPassword)).toBe(true);

    const audit = await prisma.auditLog.findMany({ where: { entityId: created.userId } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: AuditAction.ADMIN_CREATED, actorUserId: null });
    expect(JSON.stringify(audit[0])).not.toContain(created.temporaryPassword);

    // The account works through the real login, and is sent to change its password.
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .send({ loginId: 'umar.azeez', password: created.temporaryPassword })
      .expect(200);
    expect(res.body).toMatchObject({ user: { role: 'SUPER_ADMIN', mustChangePassword: true } });
  });

  it('refuses a second Super Admin unless --additional', async () => {
    await createSuperAdmin(prisma, { username: 'first', displayName: 'First Head' });
    await expect(
      createSuperAdmin(prisma, { username: 'second', displayName: 'Second Head' }),
    ).rejects.toThrow(CreateSuperAdminError);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);

    await createSuperAdmin(prisma, {
      username: 'second',
      displayName: 'Second Head',
      additional: true,
    });
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(2);
  });

  it('refuses a taken or invalid username', async () => {
    await createSuperAdmin(prisma, { username: 'head', displayName: 'Head Teacher' });
    await expect(
      createSuperAdmin(prisma, { username: 'head', displayName: 'Other', additional: true }),
    ).rejects.toThrow('already taken');
    await expect(
      createSuperAdmin(prisma, { username: '08031234567', displayName: 'Phone Like' }),
    ).rejects.toThrow(CreateSuperAdminError);
  });
});
