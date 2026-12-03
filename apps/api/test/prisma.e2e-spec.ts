import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { createTestApp } from './utils/create-test-app';
import { resetDatabase } from './utils/reset-database';

describe('Prisma (first-hour check)', () => {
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

  it('commits an interactive transaction with its audit row', async () => {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { role: 'ADMIN', loginId: 'ADMIN1', passwordHash: 'not-a-real-hash' },
      });
      await tx.auditLog.create({
        data: { action: 'user.created', entityType: 'User', entityId: user.id },
      });
    });
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it('rolls back every write when the transaction throws', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { role: 'ADMIN', loginId: 'ADMIN2', passwordHash: 'not-a-real-hash' },
        });
        await tx.auditLog.create({
          data: { action: 'user.created', entityType: 'User', entityId: user.id },
        });
        throw new Error('fail after writes');
      }),
    ).rejects.toThrow('fail after writes');

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('enforces the unique loginId', async () => {
    await prisma.user.create({ data: { role: 'ADMIN', loginId: 'DUP', passwordHash: 'x' } });
    await expect(
      prisma.user.create({ data: { role: 'TEACHER', loginId: 'DUP', passwordHash: 'x' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('starts each test with empty tables', async () => {
    expect(await prisma.user.count()).toBe(0);
  });
});
