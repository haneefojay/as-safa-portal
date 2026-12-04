import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import { createSchoolBasics, createUser } from './utils/fixtures';
import { api, login, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

/**
 * BE-1 exit criteria: Super Admin creates an Admin; the Admin creates a student and a teacher;
 * each logs in with the one-time password, is forced to change it, and lands on /auth/me with
 * the right role.
 */
describe('BE-1 exit flow', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  async function firstLogin(loginId: string, temporaryPassword: string, newPassword: string) {
    const loginRes = await api(app)
      .post('/auth/login')
      .send({ loginId, password: temporaryPassword })
      .expect(200);
    expect(loginRes.body.user.mustChangePassword).toBe(true);
    const tempCookie = sessionCookieFrom(loginRes);
    await api(app, tempCookie).get('/audit-logs').expect(403);
    const changed = await api(app, tempCookie)
      .post('/auth/change-password')
      .send({ currentPassword: temporaryPassword, newPassword, confirmPassword: newPassword })
      .expect(200);
    const cookie = sessionCookieFrom(changed);
    return {
      cookie,
      me: (await api(app, cookie).get('/auth/me').expect(200)).body as { user: { role: string } },
    };
  }

  it('works end to end', async () => {
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN', loginId: 'superadmin' });
    const superCookie = await login(app, 'superadmin', superAdmin.password);
    const { jss1 } = await createSchoolBasics(prisma);

    const adminRes = await api(app, superCookie)
      .post('/admins')
      .send({ username: 'mrs.bello', displayName: 'Mrs Bello' })
      .expect(201);
    const admin = await firstLogin(
      'mrs.bello',
      adminRes.body.temporaryPassword as string,
      'Office-Desk-2026',
    );
    expect(admin.me.user.role).toBe('ADMIN');

    const studentRes = await api(app, admin.cookie)
      .post('/students')
      .send({
        studentNumber: 'STU-001',
        admissionNumber: 'ASA/2026/001',
        firstName: 'Aisha',
        lastName: 'Bello',
        dateOfBirth: '2014-05-01',
        parentPhone: '0803 123 4567',
        homeAddress: '12 Lagos-Badagry Expressway, Agbara',
        stateOfOrigin: 'Ogun',
        classId: jss1.id,
      })
      .expect(201);
    const student = await firstLogin(
      'asa/2026/001',
      studentRes.body.temporaryPassword as string,
      'Blue-Uniform-7',
    );
    expect(student.me.user.role).toBe('STUDENT');

    const teacherRes = await api(app, admin.cookie)
      .post('/teachers')
      .send({
        teacherNumber: 'T014',
        firstName: 'Musa',
        lastName: 'Adebayo',
        phone: '0805 555 1234',
      })
      .expect(201);
    const teacher = await firstLogin(
      't014',
      teacherRes.body.temporaryPassword as string,
      'Chalk-Board-42',
    );
    expect(teacher.me.user.role).toBe('TEACHER');

    // Revoking the teacher logs them out instantly.
    await api(app, admin.cookie).post(`/teachers/${teacherRes.body.teacher.id}/revoke`).expect(200);
    await api(app, teacher.cookie).get('/auth/me').expect(401);
  });
});
