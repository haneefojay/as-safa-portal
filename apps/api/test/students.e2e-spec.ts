import { type NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import { FileStorage } from '../src/infra/file-storage/file-storage.service';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  createSchoolBasics,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createUser,
  type TestUser,
} from './utils/fixtures';
import { api, login, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const validStudent = {
  studentNumber: 'stu-0001',
  admissionNumber: 'asa/2024/015',
  firstName: 'Aisha',
  middleName: 'Kemi',
  lastName: 'Bello',
  dateOfBirth: '2014-05-01',
  parentPhone: '0803 123 4567',
  homeAddress: '12 Lagos-Badagry Expressway, Agbara',
  stateOfOrigin: 'Ogun',
};

describe('students (BE-1.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let cookie: string;
  let classId: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
    classId = (await createSchoolBasics(prisma)).jss1.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (overrides: object = {}) =>
    api(app, cookie)
      .post('/students')
      .send({ ...validStudent, classId, ...overrides });

  describe('create', () => {
    it('creates the student and login; the student must change the temporary password', async () => {
      const res = await create().expect(201);
      expect(res.body.student).toMatchObject({
        studentNumber: 'STU-0001',
        admissionNumber: 'ASA/2024/015',
        firstName: 'Aisha',
        middleName: 'Kemi',
        lastName: 'Bello',
        dateOfBirth: '2014-05-01',
        age: 12,
        parentPhone: '+2348031234567',
        residency: 'DAY',
        status: 'ACTIVE',
        hasPhoto: false,
        currentEnrollment: {
          classId,
          className: 'JSS1',
          classLevel: 'JSS',
          sessionName: '2026/2027',
        },
        account: { status: 'ACTIVE', mustChangePassword: true, lastLoginAt: null },
      });
      const temporaryPassword = res.body.temporaryPassword as string;

      const loginRes = await api(app)
        .post('/auth/login')
        .send({ loginId: 'asa/2024/015', password: temporaryPassword })
        .expect(200);
      expect(loginRes.body.user).toMatchObject({
        role: 'STUDENT',
        displayName: 'Aisha Bello',
        mustChangePassword: true,
      });
      const studentCookie = sessionCookieFrom(loginRes);
      expect((await api(app, studentCookie).get('/me/student').expect(403)).body.error.code).toBe(
        'PASSWORD_CHANGE_REQUIRED',
      );
      const changed = await api(app, studentCookie)
        .post('/auth/change-password')
        .send({
          currentPassword: temporaryPassword,
          newPassword: 'Suya-Spot-2026',
          confirmPassword: 'Suya-Spot-2026',
        })
        .expect(200);
      await api(app, sessionCookieFrom(changed)).get('/me/student').expect(200);

      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.created' } });
      expect(audit).toMatchObject({
        entityType: 'Student',
        entityId: res.body.student.id,
        actorUserId: admin.id,
      });
      expect(JSON.stringify(audit)).not.toContain(temporaryPassword);
    });

    it('validates the brief §5.3 fields', async () => {
      const fieldErrors = async (overrides: object) =>
        ((await create(overrides).expect(400)).body.error.details as { path: string[] }[]).map(
          (d) => d.path[0],
        );

      expect(await fieldErrors({ dateOfBirth: '2030-01-01' })).toContain('dateOfBirth');
      expect(await fieldErrors({ dateOfBirth: '1990-01-01' })).toContain('dateOfBirth');
      expect(await fieldErrors({ dateOfBirth: '2015-02-29' })).toContain('dateOfBirth');
      expect(await fieldErrors({ parentPhone: '01 234 5678' })).toContain('parentPhone');
      expect(await fieldErrors({ parentPhone: '+44 7700 900123' })).toContain('parentPhone');
      expect(await fieldErrors({ stateOfOrigin: 'Atlantis' })).toContain('stateOfOrigin');
      expect(await fieldErrors({ admissionNumber: '08031234567' })).toContain('admissionNumber');
      expect(await fieldErrors({ firstName: '' })).toContain('firstName');
      expect(await fieldErrors({ homeAddress: undefined })).toContain('homeAddress');
    });

    it('accepts every Nigerian phone format and stores E.164', async () => {
      for (const [i, phone] of [
        '8031234567',
        '2348031234567',
        '+234 803 123 4567',
        '0803-123-4567',
      ].entries()) {
        const res = await create({
          studentNumber: `S${i}`,
          admissionNumber: `A${i}`,
          parentPhone: phone,
        }).expect(201);
        expect(res.body.student.parentPhone).toBe('+2348031234567');
      }
    });

    it('rejects duplicate Student ID and Admission Number with 409 naming the field', async () => {
      await create().expect(201);
      const dupStudentNumber = await create({ admissionNumber: 'ASA/2024/999' }).expect(409);
      expect(dupStudentNumber.body.error).toMatchObject({
        code: 'DUPLICATE_FIELD',
        details: [{ path: ['studentNumber'] }],
      });
      const dupAdmission = await create({
        studentNumber: 'STU-0002',
        admissionNumber: 'Asa/2024/015',
      }).expect(409);
      expect(dupAdmission.body.error.details[0].path).toEqual(['admissionNumber']);
    });

    it('rejects an Admission Number already used as another Login ID', async () => {
      await createTeacherUser(prisma, { teacherNumber: 'T001' });
      const res = await create({ admissionNumber: 't001' }).expect(409);
      expect(res.body.error.details[0].path).toEqual(['admissionNumber']);
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      await create().expect(201);
      await create({
        studentNumber: 'STU-0002',
        admissionNumber: 'ASA/2024/016',
        firstName: 'Musa',
        middleName: null,
        lastName: 'Okafor',
      }).expect(201);
      await create({
        studentNumber: 'XYZ-77',
        admissionNumber: 'ASA/2023/101',
        firstName: 'Bolanle',
        middleName: '',
        lastName: 'Adeyemi',
      }).expect(201);
    });

    const search = async (q: string) =>
      (
        (
          await api(app, cookie)
            .get(`/students?q=${encodeURIComponent(q)}`)
            .expect(200)
        ).body.items as {
          lastName: string;
        }[]
      ).map((item) => item.lastName);

    it('matches partial names in any order, ignoring case', async () => {
      expect(await search('bell')).toEqual(['Bello']);
      expect(await search('aisha bello')).toEqual(['Bello']);
      expect(await search('Bello Aisha')).toEqual(['Bello']);
      expect(await search('kemi')).toEqual(['Bello']);
      expect(await search('musa okafor')).toEqual(['Okafor']);
      expect(await search('a')).toEqual(['Adeyemi', 'Bello', 'Okafor']);
    });

    it('matches Student ID and Admission Number exactly or by prefix', async () => {
      expect(await search('xyz-77')).toEqual(['Adeyemi']);
      expect(await search('XYZ')).toEqual(['Adeyemi']);
      expect(await search('asa/2024/016')).toEqual(['Okafor']);
      expect(await search('ASA/2024')).toEqual(['Bello', 'Okafor']);
    });

    it('treats LIKE wildcards literally', async () => {
      expect(await search('%')).toEqual([]);
      expect(await search('_')).toEqual([]);
    });

    it('paginates, filters by status and masks phone numbers in the list', async () => {
      const page = await api(app, cookie).get('/students?pageSize=2&page=2').expect(200);
      expect(page.body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
      expect(page.body.items).toHaveLength(1);
      expect(page.body.items[0].parentPhoneMasked).toBe('+234803****567');
      expect(JSON.stringify(page.body)).not.toContain('+2348031234567');

      const past = await api(app, cookie).get('/students?pageSize=2&page=5').expect(200);
      expect(past.body).toMatchObject({ total: 3, items: [] });

      const withdrawn = await api(app, cookie).get('/students?status=WITHDRAWN').expect(200);
      expect(withdrawn.body.total).toBe(0);
    });
  });

  describe('edit and account actions', () => {
    it('an Admission Number change moves the Login ID (audited)', async () => {
      const created = await create().expect(201);
      const id = created.body.student.id as string;
      const res = await api(app, cookie)
        .patch(`/students/${id}`)
        .send({ admissionNumber: 'asa/2024/115', parentPhone: '0805 555 1234' })
        .expect(200);
      expect(res.body).toMatchObject({
        admissionNumber: 'ASA/2024/115',
        parentPhone: '+2348055551234',
      });

      const password = created.body.temporaryPassword as string;
      await api(app).post('/auth/login').send({ loginId: 'ASA/2024/015', password }).expect(401);
      await login(app, 'ASA/2024/115', password);

      const moved = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'student.loginId.changed' },
      });
      expect(moved).toMatchObject({
        before: { admissionNumber: 'ASA/2024/015' },
        after: { admissionNumber: 'ASA/2024/115' },
      });
      const updated = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'student.updated' },
      });
      expect(updated.after).toMatchObject({ parentPhone: '+234805****234' });
      expect(JSON.stringify(updated)).not.toContain('+2348055551234');
    });

    it('updates names in the login display name; rejects duplicates and empty patches', async () => {
      const created = await create().expect(201);
      const other = await create({
        studentNumber: 'STU-0002',
        admissionNumber: 'ASA/2024/016',
      }).expect(201);
      const id = created.body.student.id as string;
      await api(app, cookie).patch(`/students/${id}`).send({ lastName: 'Bello-Ade' }).expect(200);
      expect(
        (await prisma.user.findFirstOrThrow({ where: { loginId: 'ASA/2024/015' } })).displayName,
      ).toBe('Aisha Bello-Ade');
      await api(app, cookie)
        .patch(`/students/${id}`)
        .send({ studentNumber: other.body.student.studentNumber })
        .expect(409);
      await api(app, cookie).patch(`/students/${id}`).send({}).expect(400);
    });

    it('returns the full profile, and 404 for an unknown student', async () => {
      const created = await create().expect(201);
      await api(app, cookie).get(`/students/${created.body.student.id}`).expect(200);
      await api(app, cookie).get('/students/1b4e28ba-2fa1-41d2-883f-0016d3cca427').expect(404);
    });

    it('resets the password, clears a lockout and deactivates/reactivates', async () => {
      const student = await createStudentUser(prisma);
      const studentCookie = await login(app, student.loginId, student.password);

      const reset = await api(app, cookie)
        .post(`/students/${student.studentId}/reset-password`)
        .expect(200);
      await api(app, studentCookie).get('/auth/me').expect(401);
      const temp = reset.body.temporaryPassword as string;

      for (let i = 0; i < 5; i += 1) {
        await api(app)
          .post('/auth/login')
          .send({ loginId: student.loginId, password: 'wrong-one' })
          .expect(401);
      }
      await api(app)
        .post('/auth/login')
        .send({ loginId: student.loginId, password: temp })
        .expect(423);
      await api(app, cookie).post(`/students/${student.studentId}/clear-lockout`).expect(204);
      const fresh = await login(app, student.loginId, temp);
      expect(await prisma.auditLog.count({ where: { action: 'auth.lockout.cleared' } })).toBe(1);

      const deactivated = await api(app, cookie)
        .post(`/students/${student.studentId}/deactivate`)
        .expect(200);
      expect(deactivated.body).toMatchObject({
        status: 'WITHDRAWN',
        account: { status: 'REVOKED' },
      });
      await api(app, fresh).get('/auth/me').expect(401);
      await api(app)
        .post('/auth/login')
        .send({ loginId: student.loginId, password: temp })
        .expect(401);

      const reactivated = await api(app, cookie)
        .post(`/students/${student.studentId}/reactivate`)
        .expect(200);
      expect(reactivated.body.student).toMatchObject({
        status: 'ACTIVE',
        account: { status: 'ACTIVE', mustChangePassword: true },
      });
      await api(app)
        .post('/auth/login')
        .send({ loginId: student.loginId, password: temp })
        .expect(401);
      await login(app, student.loginId, reactivated.body.temporaryPassword as string);
      expect(await prisma.auditLog.count({ where: { action: 'user.restored' } })).toBe(1);
      await api(app, cookie).post(`/students/${student.studentId}/reactivate`).expect(409);
    });
  });

  describe('photos', () => {
    const png = () =>
      sharp({ create: { width: 900, height: 900, channels: 3, background: '#2a6' } })
        .png()
        .toBuffer();

    it('uploads, re-encodes, serves to the Admin and the student only, and deletes', async () => {
      const student = await createStudentUser(prisma);
      const other = await createStudentUser(prisma);
      const teacher = await createTeacherUser(prisma);

      const up = await api(app, cookie)
        .put(`/students/${student.studentId}/photo`)
        .attach('photo', await png(), { filename: 'aisha.png', contentType: 'image/png' })
        .expect(200);
      expect(up.body.hasPhoto).toBe(true);

      const asAdmin = await api(app, cookie)
        .get(`/students/${student.studentId}/photo`)
        .expect(200);
      expect(asAdmin.headers['content-type']).toBe('image/webp');
      expect((await sharp(asAdmin.body as Buffer).metadata()).width).toBe(600);

      const ownCookie = await login(app, student.loginId, student.password);
      await api(app, ownCookie).get(`/students/${student.studentId}/photo`).expect(200);

      const otherCookie = await login(app, other.loginId, other.password);
      await api(app, otherCookie).get(`/students/${student.studentId}/photo`).expect(404);

      const teacherCookie = await login(app, teacher.loginId, teacher.password);
      await api(app, teacherCookie).get(`/students/${student.studentId}/photo`).expect(403);

      await api(app, cookie).delete(`/students/${student.studentId}/photo`).expect(204);
      await api(app, cookie).get(`/students/${student.studentId}/photo`).expect(404);
    });

    it('rejects a renamed .exe by its bytes', async () => {
      const student = await createStudentUser(prisma);
      const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(1024, 0x90)]);
      const res = await api(app, cookie)
        .put(`/students/${student.studentId}/photo`)
        .attach('photo', exe, { filename: 'photo.jpg', contentType: 'image/jpeg' })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
    });

    it('rejects files over 3 MB (413)', async () => {
      const student = await createStudentUser(prisma);
      const big = Buffer.concat([await png(), Buffer.alloc(3 * 1024 * 1024)]);
      await api(app, cookie)
        .put(`/students/${student.studentId}/photo`)
        .attach('photo', big, { filename: 'big.png', contentType: 'image/png' })
        .expect(413);
    });
  });

  describe('permanent delete (ADR-0024)', () => {
    let superCookie: string;
    beforeEach(async () => {
      const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
      superCookie = await login(app, superAdmin.loginId, superAdmin.password);
    });

    it('the Super Admin deletes a record added by mistake: student, login, enrollment and photo', async () => {
      const created = await create().expect(201);
      const id = created.body.student.id as string;
      await api(app, cookie)
        .put(`/students/${id}/photo`)
        .attach(
          'photo',
          await sharp({ create: { width: 50, height: 50, channels: 3, background: '#036' } })
            .png()
            .toBuffer(),
          { filename: 'p.png', contentType: 'image/png' },
        )
        .expect(200);
      const { userId, photoKey } = await prisma.student.findUniqueOrThrow({ where: { id } });

      // Admins cannot delete; the Super Admin can.
      await api(app, cookie).delete(`/students/${id}`).expect(403);
      await api(app, superCookie).delete(`/students/${id}`).expect(204);

      expect(await prisma.student.findUnique({ where: { id } })).toBeNull();
      expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
      expect(await prisma.enrollment.count({ where: { studentId: id } })).toBe(0);
      expect(await app.get(FileStorage).get(photoKey!)).toBeNull();
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'student.deleted', entityId: id },
      });
      expect(audit.before).toMatchObject({
        studentNumber: 'STU-0001',
        admissionNumber: 'ASA/2024/015',
        firstName: 'Aisha',
        lastName: 'Bello',
        classes: ['JSS1'],
      });
      expect(JSON.stringify(audit.before)).not.toContain('+234');

      // The Student ID and Admission Number are free again, and a second delete is a 404.
      await create().expect(201);
      await api(app, superCookie).delete(`/students/${id}`).expect(404);
    });

    it('refuses (409) once the student has scores, and keeps every record', async () => {
      const created = await create().expect(201);
      const id = created.body.student.id as string;
      const enrollment = await prisma.enrollment.findFirstOrThrow({ where: { studentId: id } });
      const term = await prisma.term.findFirstOrThrow({
        where: { sessionId: enrollment.sessionId },
      });
      const subject = await createSubject(prisma, 'Mathematics');
      await prisma.result.create({
        data: {
          enrollmentId: enrollment.id,
          subjectId: subject.id,
          termId: term.id,
          test1: 15,
          enteredById: admin.id,
          updatedById: admin.id,
        },
      });

      const res = await api(app, superCookie).delete(`/students/${id}`).expect(409);
      expect(res.body.error.message).toContain('Deactivate them instead');
      expect(await prisma.student.count({ where: { id } })).toBe(1);
      expect(await prisma.enrollment.count({ where: { studentId: id } })).toBe(1);
    });

    it('refuses (409) once the student has signed in', async () => {
      const student = await createStudentUser(prisma);
      await login(app, student.loginId, student.password);
      const res = await api(app, superCookie).delete(`/students/${student.studentId}`).expect(409);
      expect(res.body.error.message).toContain('signed in');
      expect(await prisma.student.count({ where: { id: student.studentId } })).toBe(1);
    });
  });

  describe('own profile and access', () => {
    it('GET /me/student returns only the student’s own profile', async () => {
      const student = await createStudentUser(prisma, { firstName: 'Zainab' });
      await createStudentUser(prisma, { firstName: 'Other' });
      const studentCookie = await login(app, student.loginId, student.password);
      const res = await api(app, studentCookie).get('/me/student').expect(200);
      expect(res.body).toMatchObject({ id: student.studentId, firstName: 'Zainab' });
      expect(res.body.account).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('Other');
    });

    it('student routes are for Admins; /me/student is for students', async () => {
      const student = await createStudentUser(prisma);
      const teacher = await createTeacherUser(prisma);
      for (const user of [student, teacher]) {
        const userCookie = await login(app, user.loginId, user.password);
        await api(app, userCookie).get('/students').expect(403);
        await api(app, userCookie).get(`/students/${student.studentId}`).expect(403);
        await api(app, userCookie).post('/students').send(validStudent).expect(403);
      }
      await api(app, cookie).get('/me/student').expect(403);
      const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
      await api(app, await login(app, superAdmin.loginId, superAdmin.password))
        .get('/students')
        .expect(200);
    });
  });
});
