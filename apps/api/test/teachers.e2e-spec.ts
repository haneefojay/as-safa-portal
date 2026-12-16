import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createClassTeacher,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createTeachingAssignment,
  createUser,
  type TestUser,
} from './utils/fixtures';
import { api, login, sessionCookieFrom } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const validTeacher = {
  teacherNumber: 'asa/t/014',
  firstName: 'Musa',
  lastName: 'Adebayo',
  phone: '0803 123 4567',
};

describe('teachers (BE-1.5)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let cookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (overrides: object = {}) =>
    api(app, cookie)
      .post('/teachers')
      .send({ ...validTeacher, ...overrides });

  it('creates a teacher who logs in with the Teacher ID, not the phone number', async () => {
    const res = await create().expect(201);
    expect(res.body.teacher).toMatchObject({
      teacherNumber: 'ASA/T/014',
      firstName: 'Musa',
      lastName: 'Adebayo',
      phone: '+2348031234567',
      status: 'ACTIVE',
      assignments: [],
      classTeacherOf: [],
      account: { status: 'ACTIVE', mustChangePassword: true },
    });
    const password = res.body.temporaryPassword as string;

    await api(app).post('/auth/login').send({ loginId: '08031234567', password }).expect(401);
    const loginRes = await api(app)
      .post('/auth/login')
      .send({ loginId: 'asa/t/014', password })
      .expect(200);
    expect(loginRes.body.user).toMatchObject({
      role: 'TEACHER',
      displayName: 'Musa Adebayo',
      mustChangePassword: true,
    });

    const changed = await api(app, sessionCookieFrom(loginRes))
      .post('/auth/change-password')
      .send({
        currentPassword: password,
        newPassword: 'Chalk-And-Duster-1',
        confirmPassword: 'Chalk-And-Duster-1',
      })
      .expect(200);
    const own = await api(app, sessionCookieFrom(changed)).get('/me/teacher').expect(200);
    expect(own.body).toMatchObject({ teacherNumber: 'ASA/T/014', firstName: 'Musa' });
    expect(own.body.account).toBeUndefined();

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'user.created', entityType: 'Teacher' },
    });
    expect(audit.after).toMatchObject({ teacherNumber: 'ASA/T/014', phone: '+234803****567' });
  });

  it('validates fields: no middle name, Teacher ID format, Nigerian mobile', async () => {
    const paths = async (overrides: object) =>
      ((await create(overrides).expect(400)).body.error.details as { path: string[] }[]).map(
        (d) => d.path[0],
      );
    expect(await paths({ teacherNumber: 'T' })).toContain('teacherNumber');
    expect(await paths({ teacherNumber: 'T 001' })).toContain('teacherNumber');
    expect(await paths({ teacherNumber: '08031234567' })).toContain('teacherNumber');
    expect(await paths({ phone: '12345' })).toContain('phone');
    expect(await paths({ firstName: '' })).toContain('firstName');
    const stripped = await create({ middleName: 'Ignored' }).expect(201);
    expect(stripped.body.teacher.middleName).toBeUndefined();
  });

  it('rejects a taken Teacher ID (any Login ID) and a phone used by another teacher', async () => {
    await create().expect(201);
    const sameId = await create({ phone: '0805 000 0001' }).expect(409);
    expect(sameId.body.error).toMatchObject({
      code: 'DUPLICATE_FIELD',
      details: [{ path: ['teacherNumber'] }],
    });
    const samePhone = await create({ teacherNumber: 'T002' }).expect(409);
    expect(samePhone.body.error.details[0].path).toEqual(['phone']);
    await createStudentUser(prisma, { admissionNumber: 'ADM100' });
    const studentLogin = await create({ teacherNumber: 'adm100', phone: '0805 000 0002' }).expect(
      409,
    );
    expect(studentLogin.body.error.details[0].path).toEqual(['teacherNumber']);
  });

  it('searches by name, Teacher ID and phone; masks phones in the list', async () => {
    await create().expect(201);
    await create({
      teacherNumber: 'T002',
      firstName: 'Ngozi',
      lastName: 'Eze',
      phone: '0805 555 1234',
    }).expect(201);
    const search = async (q: string) =>
      (
        (
          await api(app, cookie)
            .get(`/teachers?q=${encodeURIComponent(q)}`)
            .expect(200)
        ).body.items as {
          lastName: string;
        }[]
      ).map((item) => item.lastName);

    expect(await search('ngoz')).toEqual(['Eze']);
    expect(await search('Adebayo Musa')).toEqual(['Adebayo']);
    expect(await search('asa/t')).toEqual(['Adebayo']);
    expect(await search('08055551234')).toEqual(['Eze']);
    expect(await search('+234 805 555 1234')).toEqual(['Eze']);

    const list = await api(app, cookie).get('/teachers').expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items[0]).toMatchObject({
      lastName: 'Adebayo',
      phoneMasked: '+234803****567',
    });
    expect(JSON.stringify(list.body)).not.toContain('+2348031234567');
  });

  it('a Teacher ID change moves the Login ID; a phone change does not', async () => {
    const created = await create().expect(201);
    const id = created.body.teacher.id as string;
    const password = created.body.temporaryPassword as string;

    await api(app, cookie).patch(`/teachers/${id}`).send({ phone: '0806 111 2222' }).expect(200);
    await login(app, 'ASA/T/014', password);

    const res = await api(app, cookie)
      .patch(`/teachers/${id}`)
      .send({ teacherNumber: 't-014' })
      .expect(200);
    expect(res.body.teacherNumber).toBe('T-014');
    await api(app).post('/auth/login').send({ loginId: 'ASA/T/014', password }).expect(401);
    await login(app, 'T-014', password);

    const audits = await prisma.auditLog.findMany({
      where: { action: 'teacher.updated' },
      orderBy: { at: 'asc' },
    });
    expect(audits.map((a) => a.after)).toEqual([
      { phone: '+234806****222' },
      { teacherNumber: 'T-014' },
    ]);
  });

  it('revoke while the teacher is logged in: the next request is 401, history stays readable', async () => {
    const teacher = await createTeacherUser(prisma);
    const teacherCookie = await login(app, teacher.loginId, teacher.password);
    await api(app, teacherCookie).get('/me/teacher').expect(200);

    const revoked = await api(app, cookie)
      .post(`/teachers/${teacher.teacherId}/revoke`)
      .expect(200);
    expect(revoked.body).toMatchObject({ status: 'LEFT', account: { status: 'REVOKED' } });
    await api(app, teacherCookie).get('/me/teacher').expect(401);
    await api(app)
      .post('/auth/login')
      .send({ loginId: teacher.loginId, password: teacher.password })
      .expect(401);

    const history = await api(app, cookie).get(`/audit-logs?actorUserId=${teacher.id}`).expect(200);
    expect((history.body.items as { action: string }[]).map((item) => item.action)).toContain(
      'auth.login.success',
    );
    expect(await prisma.user.count({ where: { id: teacher.id } })).toBe(1);

    const restored = await api(app, cookie)
      .post(`/teachers/${teacher.teacherId}/restore`)
      .expect(200);
    expect(restored.body.teacher).toMatchObject({
      status: 'ACTIVE',
      account: { status: 'ACTIVE', mustChangePassword: true },
    });
    await api(app)
      .post('/auth/login')
      .send({ loginId: teacher.loginId, password: teacher.password })
      .expect(401);
    await login(app, teacher.loginId, restored.body.temporaryPassword as string);
    await api(app, cookie).post(`/teachers/${teacher.teacherId}/restore`).expect(409);
  });

  it('restore gives back the classes and subjects the revoke ended, unless taken since', async () => {
    const session = await createSession(prisma, { current: true });
    const jss1 = await createClass(prisma, { name: 'JSS1', level: 'JSS', sortOrder: 10 });
    const jss2 = await createClass(prisma, { name: 'JSS2', level: 'JSS', sortOrder: 20 });
    const maths = await createSubject(prisma, 'Mathematics');
    const english = await createSubject(prisma, 'English Language');
    const science = await createSubject(prisma, 'Basic Science');
    for (const schoolClass of [jss1, jss2]) {
      await addClassSubjects(prisma, schoolClass.id, session.id, [
        maths.id,
        english.id,
        science.id,
      ]);
    }
    const teacher = await createTeacherUser(prisma);
    const other = await createTeacherUser(prisma);
    await prisma.teacher.update({
      where: { id: other.teacherId },
      data: { firstName: 'Adebayo', lastName: 'Okon' },
    });
    const sessionId = session.id;
    const teacherId = teacher.teacherId;
    await createTeachingAssignment(prisma, {
      teacherId,
      classId: jss1.id,
      subjectId: maths.id,
      sessionId,
    });
    await createTeachingAssignment(prisma, {
      teacherId,
      classId: jss2.id,
      subjectId: maths.id,
      sessionId,
    });
    await createClassTeacher(prisma, { teacherId, classId: jss1.id, sessionId });
    // Ended by an Admin before the revoke: not the revoke's to give back.
    const earlier = await createTeachingAssignment(prisma, {
      teacherId,
      classId: jss1.id,
      subjectId: science.id,
      sessionId,
    });
    await api(app, cookie).post(`/teaching-assignments/${earlier}/end`).expect(200);

    await api(app, cookie).post(`/teachers/${teacherId}/revoke`).expect(200);
    // While they were away, JSS2 Mathematics went to someone else.
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({ teacherId: other.teacherId, classId: jss2.id, subjectId: maths.id, sessionId })
      .expect(201);

    const restored = await api(app, cookie).post(`/teachers/${teacherId}/restore`).expect(200);
    expect(restored.body.teacher.assignments).toEqual([
      expect.objectContaining({ className: 'JSS1', subjectName: 'Mathematics' }),
    ]);
    expect(restored.body.teacher.classTeacherOf).toEqual([
      expect.objectContaining({ className: 'JSS1' }),
    ]);
    expect(restored.body.notRestored).toEqual([
      {
        kind: 'TEACHING',
        className: 'JSS2',
        subjectName: 'Mathematics',
        reason: 'ALREADY_ASSIGNED',
        heldBy: 'Adebayo Okon',
      },
    ]);
    const audit = await prisma.auditLog.findMany({
      where: {
        action: 'assignment.created',
        meta: { path: ['reason'], equals: 'teacher restored' },
      },
    });
    expect(audit).toHaveLength(1);

    // A second revoke and restore gives back the same, and only that.
    await api(app, cookie).post(`/teachers/${teacherId}/revoke`).expect(200);
    const again = await api(app, cookie).post(`/teachers/${teacherId}/restore`).expect(200);
    expect(again.body.teacher.assignments).toHaveLength(1);
    expect(again.body.teacher.classTeacherOf).toHaveLength(1);
  });

  it('resets the password and clears a lockout', async () => {
    const teacher = await createTeacherUser(prisma);
    for (let i = 0; i < 5; i += 1) {
      await api(app)
        .post('/auth/login')
        .send({ loginId: teacher.loginId, password: 'wrong-one' })
        .expect(401);
    }
    await api(app)
      .post('/auth/login')
      .send({ loginId: teacher.loginId, password: teacher.password })
      .expect(423);
    await api(app, cookie).post(`/teachers/${teacher.teacherId}/clear-lockout`).expect(204);
    await login(app, teacher.loginId, teacher.password);

    const reset = await api(app, cookie)
      .post(`/teachers/${teacher.teacherId}/reset-password`)
      .expect(200);
    await api(app)
      .post('/auth/login')
      .send({ loginId: teacher.loginId, password: teacher.password })
      .expect(401);
    await login(app, teacher.loginId, reset.body.temporaryPassword as string);
  });

  it('is for Admins; /me/teacher is for teachers', async () => {
    const teacher = await createTeacherUser(prisma);
    const student = await createStudentUser(prisma);
    for (const user of [teacher, student]) {
      const userCookie = await login(app, user.loginId, user.password);
      await api(app, userCookie).get('/teachers').expect(403);
      await api(app, userCookie).get(`/teachers/${teacher.teacherId}`).expect(403);
    }
    await api(app, cookie).get('/me/teacher').expect(403);
    await api(app, cookie).get('/teachers/1b4e28ba-2fa1-41d2-883f-0016d3cca427').expect(404);
  });
});
