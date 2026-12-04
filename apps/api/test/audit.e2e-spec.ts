import { type NestExpressApplication } from '@nestjs/platform-express';
import { AuditAction, AuditEntity } from '@asafa/shared';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { createTestApp } from './utils/create-test-app';
import { createStudentUser, createTeacherUser, createUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('audit log (BE-1.2)', () => {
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

  it('writes in the same transaction: a failure after the write leaves no row', async () => {
    const audit = app.get(AuditService);
    const user = await createUser(prisma, { role: 'ADMIN' });
    await expect(
      prisma.$transaction(async (tx) => {
        await audit.record(tx, {
          actor: { userId: user.id, role: 'ADMIN' },
          action: AuditAction.SETTINGS_CHANGED,
          entityType: AuditEntity.USER,
          entityId: user.id,
        });
        throw new Error('boom after the audit write');
      }),
    ).rejects.toThrow('boom');
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('lists entries newest first with filters and pagination', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN', displayName: 'Mrs Bello' });
    const other = await createUser(prisma, { role: 'TEACHER' });
    const base = Date.UTC(2026, 11, 1, 9);
    for (let i = 0; i < 3; i += 1) {
      await prisma.auditLog.create({
        data: {
          at: new Date(base + i * 60_000),
          actorUserId: other.id,
          actorRole: 'TEACHER',
          action: 'user.password.changed',
          entityType: 'User',
          entityId: other.id,
        },
      });
    }
    const cookie = await login(app, admin.loginId, admin.password); // writes auth.login.success

    const all = await api(app, cookie).get('/audit-logs').expect(200);
    expect(all.body).toMatchObject({ page: 1, pageSize: 25, total: 4 });
    expect(all.body.items[0]).toMatchObject({
      action: 'auth.login.success',
      actor: { id: admin.id, role: 'ADMIN', displayName: 'Mrs Bello' },
    });

    const byActor = await api(app, cookie)
      .get(`/audit-logs?actorUserId=${other.id}&pageSize=2`)
      .expect(200);
    expect(byActor.body).toMatchObject({ total: 3, pageSize: 2 });
    expect(byActor.body.items).toHaveLength(2);

    const byDate = await api(app, cookie)
      .get(
        `/audit-logs?from=${new Date(base + 60_000).toISOString()}&to=${new Date(base + 120_000).toISOString()}`,
      )
      .expect(200);
    expect(byDate.body.total).toBe(1);

    const byAction = await api(app, cookie)
      .get('/audit-logs?action=auth.login.success&entityType=User')
      .expect(200);
    expect(byAction.body.total).toBe(1);

    await api(app, cookie).get('/audit-logs?actorUserId=not-a-uuid').expect(400);
  });

  it('names what each entry is about, or null when it cannot', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN', displayName: 'Mrs Bello' });
    const student = await createStudentUser(prisma, {
      admissionNumber: 'ASA/2026/007',
      firstName: 'Aisha',
      lastName: 'Okafor',
    });
    const teacher = await createTeacherUser(prisma, { teacherNumber: 'ASA-T050' });
    const entries: [string, string | null][] = [
      [AuditEntity.STUDENT, student.studentId],
      [AuditEntity.TEACHER, teacher.teacherId],
      [AuditEntity.USER, admin.id],
      [AuditEntity.GRADE_BAND, 'JSS'],
      [AuditEntity.STUDENT, '00000000-0000-4000-8000-000000000000'],
      [AuditEntity.SCHOOL_SETTING, null],
    ];
    const base = Date.UTC(2026, 11, 1, 9);
    for (const [index, [entityType, entityId]] of entries.entries()) {
      await prisma.auditLog.create({
        data: {
          at: new Date(base - index * 60_000),
          actorUserId: admin.id,
          actorRole: 'ADMIN',
          action: AuditAction.SETTINGS_CHANGED,
          entityType,
          entityId,
        },
      });
    }
    const cookie = await login(app, admin.loginId, admin.password);

    const res = await api(app, cookie)
      .get(`/audit-logs?action=${AuditAction.SETTINGS_CHANGED}`)
      .expect(200);
    const teacherName = (
      await prisma.teacher.findUniqueOrThrow({ where: { id: teacher.teacherId } })
    ).lastName;
    const { items } = res.body as { items: { entityLabel: string | null }[] };
    expect(items.map((item) => item.entityLabel)).toEqual([
      'Aisha Okafor (ASA/2026/007)',
      `Musa ${teacherName} (ASA-T050)`,
      'Mrs Bello',
      'Junior Secondary',
      null,
      null,
    ]);
  });

  it('is for Admins and the Super Admin only', async () => {
    for (const role of ['TEACHER', 'STUDENT'] as const) {
      const user = await createUser(prisma, { role });
      const cookie = await login(app, user.loginId, user.password);
      await api(app, cookie).get('/audit-logs').expect(403);
    }
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    await api(app, await login(app, superAdmin.loginId, superAdmin.password))
      .get('/audit-logs')
      .expect(200);
  });
});
