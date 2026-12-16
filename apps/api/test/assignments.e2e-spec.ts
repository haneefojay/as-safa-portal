import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createDepartment,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createUser,
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const MISSING = '00000000-0000-4000-8000-000000000000';

describe('teaching assignments and class teachers (BE-2.3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let cookie: string;
  let school: Awaited<ReturnType<typeof buildSchool>>;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
    school = await buildSchool();
  });

  afterAll(async () => {
    await app.close();
  });

  async function buildSchool() {
    const session = await createSession(prisma, { current: true });
    const ss1 = await createClass(prisma, { name: 'SS1', level: 'SSS', sortOrder: 31 });
    const ss2 = await createClass(prisma, { name: 'SS2', level: 'SSS', sortOrder: 32 });
    const ss3 = await createClass(prisma, { name: 'SS3', level: 'SSS', sortOrder: 33 });
    const chemistry = await createSubject(prisma, 'Chemistry');
    const physics = await createSubject(prisma, 'Physics');
    for (const c of [ss1, ss2, ss3]) {
      await addClassSubjects(prisma, c.id, session.id, [chemistry.id, physics.id]);
    }
    const science = await createDepartment(prisma, 'Science');
    const okafor = await createTeacherUser(prisma);
    const bello = await createTeacherUser(prisma);
    return { session, ss1, ss2, ss3, chemistry, physics, science, okafor, bello };
  }

  const loginAs = (user: TestUser) => login(app, user.loginId, user.password);

  it("the brief's example: class teacher of SS1, Chemistry in SS1 to SS3", async () => {
    const { session, ss1, ss2, ss3, chemistry, okafor, science } = school;
    const bulk = await api(app, cookie)
      .post('/teaching-assignments/bulk')
      .send({
        teacherId: okafor.teacherId,
        sessionId: session.id,
        items: [ss1, ss2, ss3].map((c) => ({ classId: c.id, subjectId: chemistry.id })),
      })
      .expect(201);
    expect(pluck(bulk.body.items, 'className')).toEqual(['SS1', 'SS2', 'SS3']);
    const ct = await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);
    expect(ct.body.classTeacher).toMatchObject({ className: 'SS1', teacherId: okafor.teacherId });

    // Two SS1 students, one offering Chemistry.
    const [a, b] = [await createStudentUser(prisma), await createStudentUser(prisma)];
    const ea = await enroll(prisma, {
      studentId: a.studentId,
      sessionId: session.id,
      classId: ss1.id,
      departmentId: science.id,
    });
    await enroll(prisma, {
      studentId: b.studentId,
      sessionId: session.id,
      classId: ss1.id,
      departmentId: science.id,
    });
    await prisma.studentSubject.create({ data: { enrollmentId: ea, subjectId: chemistry.id } });

    const teacherCookie = await loginAs(okafor);
    const mine = await api(app, teacherCookie).get('/me/assignments').expect(200);
    expect(mine.body.session).toMatchObject({ name: '2026/2027' });
    expect(mine.body.activeTerm).toMatchObject({ name: 'First Term' });
    expect(mine.body.items).toEqual([
      expect.objectContaining({
        className: 'SS1',
        subjectName: 'Chemistry',
        studentCount: 1,
        completion: { entered: 0, total: 1 }, // BE-4.2
      }),
      expect.objectContaining({ className: 'SS2', subjectName: 'Chemistry', studentCount: 0 }),
      expect.objectContaining({ className: 'SS3', subjectName: 'Chemistry', studentCount: 0 }),
    ]);
    const classTeacher = await api(app, teacherCookie).get('/me/class-teacher').expect(200);
    expect(classTeacher.body.items).toEqual([
      { classId: ss1.id, className: 'SS1', classLevel: 'SSS', studentCount: 2 },
    ]);

    const profile = await api(app, cookie).get(`/teachers/${okafor.teacherId}`).expect(200);
    expect(profile.body.assignments).toHaveLength(3);
    expect(profile.body.classTeacherOf).toEqual([{ classId: ss1.id, className: 'SS1' }]);

    expect(await prisma.auditLog.count({ where: { action: 'assignment.created' } })).toBe(3);
    expect(await prisma.auditLog.count({ where: { action: 'classTeacher.changed' } })).toBe(1);
  });

  it('a second teacher on the same slot gets 409 naming the first, unless replace', async () => {
    const { session, ss2, chemistry, okafor, bello } = school;
    const body = { classId: ss2.id, subjectId: chemistry.id, sessionId: session.id };
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({ ...body, teacherId: okafor.teacherId })
      .expect(201);
    // Same teacher again: unchanged, no duplicate.
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({ ...body, teacherId: okafor.teacherId })
      .expect(201);
    const conflict = await api(app, cookie)
      .post('/teaching-assignments')
      .send({ ...body, teacherId: bello.teacherId })
      .expect(409);
    expect(conflict.body.error.code).toBe('ASSIGNMENT_CONFLICT');
    expect(conflict.body.error.message).toMatch(
      /^SS2 Chemistry is already assigned to Musa Adebayo\d+\.$/,
    );

    const replaced = await api(app, cookie)
      .post('/teaching-assignments')
      .send({ ...body, teacherId: bello.teacherId, replace: true })
      .expect(201);
    expect(replaced.body.teacherId).toBe(bello.teacherId);
    const active = await api(app, cookie)
      .get(`/teaching-assignments?classId=${ss2.id}&active=true`)
      .expect(200);
    expect(active.body.items).toHaveLength(1);
    const ended = await api(app, cookie)
      .get(`/teaching-assignments?classId=${ss2.id}&active=false`)
      .expect(200);
    expect(ended.body.items[0]).toMatchObject({
      teacherId: okafor.teacherId,
      endedAt: expect.any(String),
    });
  });

  it('bulk is all or nothing with an error per bad item', async () => {
    const { session, ss1, ss2, chemistry, okafor, bello } = school;
    const english = await createSubject(prisma, 'English');
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: bello.teacherId,
        classId: ss2.id,
        subjectId: chemistry.id,
        sessionId: session.id,
      })
      .expect(201);
    const res = await api(app, cookie)
      .post('/teaching-assignments/bulk')
      .send({
        teacherId: okafor.teacherId,
        sessionId: session.id,
        items: [
          { classId: ss1.id, subjectId: chemistry.id },
          { classId: ss2.id, subjectId: chemistry.id },
          { classId: ss1.id, subjectId: english.id },
        ],
      })
      .expect(409);
    expect(pluck(res.body.error.details, 'path')).toEqual([
      ['items', 1],
      ['items', 2],
    ]);
    expect(await prisma.teachingAssignment.count({ where: { teacherId: okafor.teacherId } })).toBe(
      0,
    );
  });

  it('requires the subject in the class list and an active teacher', async () => {
    const { session, ss1, okafor } = school;
    const english = await createSubject(prisma, 'English');
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: okafor.teacherId,
        classId: ss1.id,
        subjectId: english.id,
        sessionId: session.id,
      })
      .expect(400);
    await prisma.teacher.update({ where: { id: okafor.teacherId }, data: { status: 'LEFT' } });
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: okafor.teacherId,
        classId: ss1.id,
        subjectId: school.chemistry.id,
        sessionId: session.id,
      })
      .expect(400);
  });

  it('ends an assignment once', async () => {
    const { session, ss1, chemistry, okafor } = school;
    const res = await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: okafor.teacherId,
        classId: ss1.id,
        subjectId: chemistry.id,
        sessionId: session.id,
      })
      .expect(201);
    const ended = await api(app, cookie)
      .post(`/teaching-assignments/${res.body.id}/end`)
      .expect(200);
    expect(ended.body.endedAt).not.toBeNull();
    await api(app, cookie).post(`/teaching-assignments/${res.body.id}/end`).expect(409);
  });

  it('changing the class teacher ends the previous one; null removes', async () => {
    const { session, ss1, okafor, bello } = school;
    await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);
    await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: bello.teacherId, sessionId: session.id })
      .expect(200);
    const rows = await prisma.classTeacherAssignment.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => [r.teacherId, r.endedAt === null])).toEqual([
      [okafor.teacherId, false],
      [bello.teacherId, true],
    ]);
    const removed = await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: null, sessionId: session.id })
      .expect(200);
    expect(removed.body.classTeacher).toBeNull();
    expect(await prisma.classTeacherAssignment.count({ where: { endedAt: null } })).toBe(0);
  });

  it('reads the class teacher of a class, for the current session by default', async () => {
    const { session, ss1, okafor } = school;
    const none = await api(app, cookie).get(`/classes/${ss1.id}/class-teacher`).expect(200);
    expect(none.body).toEqual({ classTeacher: null });
    await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);
    const current = await api(app, cookie).get(`/classes/${ss1.id}/class-teacher`).expect(200);
    expect(current.body.classTeacher).toMatchObject({
      teacherId: okafor.teacherId,
      classId: ss1.id,
      sessionId: session.id,
      endedAt: null,
    });
    const named = await api(app, cookie)
      .get(`/classes/${ss1.id}/class-teacher`)
      .query({ sessionId: session.id })
      .expect(200);
    expect(named.body.classTeacher.teacherId).toBe(okafor.teacherId);
    await api(app, cookie).get(`/classes/${MISSING}/class-teacher`).expect(404);
    await api(app, cookie)
      .get(`/classes/${ss1.id}/class-teacher`)
      .query({ sessionId: MISSING })
      .expect(404);
  });

  it('handover moves every active assignment and the class-teacher role', async () => {
    const { session, ss1, ss2, chemistry, physics, okafor, bello } = school;
    await api(app, cookie)
      .post('/teaching-assignments/bulk')
      .send({
        teacherId: okafor.teacherId,
        sessionId: session.id,
        items: [
          { classId: ss1.id, subjectId: chemistry.id },
          { classId: ss2.id, subjectId: physics.id },
        ],
      })
      .expect(201);
    await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);

    const res = await api(app, cookie)
      .post(`/teachers/${okafor.teacherId}/handover`)
      .send({ toTeacherId: bello.teacherId, sessionId: session.id })
      .expect(200);
    expect(res.body).toEqual({ teachingAssignments: 2, classTeacherRoles: 1 });
    const active = await prisma.teachingAssignment.findMany({ where: { endedAt: null } });
    expect(active.every((a) => a.teacherId === bello.teacherId)).toBe(true);
    expect(active).toHaveLength(2);
    const belloCookie = await loginAs(bello);
    const mine = await api(app, belloCookie).get('/me/class-teacher').expect(200);
    expect(mine.body.items).toHaveLength(1);
    const handoverAudit = await prisma.auditLog.findMany({
      where: { action: 'assignment.created' },
    });
    expect(
      handoverAudit.filter((a) => (a.meta as { handover?: unknown } | null)?.handover),
    ).toHaveLength(2);

    await api(app, cookie)
      .post(`/teachers/${okafor.teacherId}/handover`)
      .send({ toTeacherId: okafor.teacherId, sessionId: session.id })
      .expect(400);
  });

  it('a revoked teacher has no active assignments', async () => {
    const { session, ss1, chemistry, okafor } = school;
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: okafor.teacherId,
        classId: ss1.id,
        subjectId: chemistry.id,
        sessionId: session.id,
      })
      .expect(201);
    await api(app, cookie)
      .put(`/classes/${ss1.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);
    const revoked = await api(app, cookie).post(`/teachers/${okafor.teacherId}/revoke`).expect(200);
    expect(revoked.body).toMatchObject({ status: 'LEFT', assignments: [], classTeacherOf: [] });
    expect(await prisma.teachingAssignment.count({ where: { endedAt: null } })).toBe(0);
    expect(await prisma.classTeacherAssignment.count({ where: { endedAt: null } })).toBe(0);
  });

  it('/me endpoints are for teachers only and empty without a current session', async () => {
    const student = await createStudentUser(prisma);
    await api(app, await loginAs(student))
      .get('/me/assignments')
      .expect(403);
    await api(app, cookie).get('/me/assignments').expect(403);
    await prisma.academicSession.updateMany({ data: { status: 'UPCOMING' } });
    const res = await api(app, await loginAs(school.okafor))
      .get('/me/assignments')
      .expect(200);
    expect(res.body).toEqual({ session: null, activeTerm: null, items: [], editWindows: [] });
  });

  it('a teacher reads the list of a class they teach or lead, and 404 for any other class', async () => {
    const { session, ss1, ss2, ss3, chemistry, okafor, bello, science } = school;
    await api(app, cookie)
      .post('/teaching-assignments')
      .send({
        teacherId: okafor.teacherId,
        classId: ss1.id,
        subjectId: chemistry.id,
        sessionId: session.id,
      })
      .expect(201);
    await api(app, cookie)
      .put(`/classes/${ss2.id}/class-teacher`)
      .send({ teacherId: okafor.teacherId, sessionId: session.id })
      .expect(200);
    const pupil = await createStudentUser(prisma, { firstName: 'Zainab', lastName: 'Aliyu' });
    await enroll(prisma, {
      studentId: pupil.studentId,
      sessionId: session.id,
      classId: ss1.id,
      departmentId: science.id,
    });
    // A withdrawn (deactivated) classmate is left off the teacher's list.
    const withdrawn = await createStudentUser(prisma, { firstName: 'Adamu', lastName: 'Abubakar' });
    await enroll(prisma, {
      studentId: withdrawn.studentId,
      sessionId: session.id,
      classId: ss1.id,
      departmentId: science.id,
    });
    await prisma.student.update({
      where: { id: withdrawn.studentId },
      data: { status: 'WITHDRAWN' },
    });

    const t = api(app, await loginAs(okafor));
    const list = await t.get(`/me/classes/${ss1.id}/students`).expect(200);
    expect(list.body).toEqual({
      classId: ss1.id,
      className: 'SS1',
      sessionId: session.id,
      items: [
        {
          studentId: pupil.studentId,
          admissionNumber: pupil.loginId,
          firstName: 'Zainab',
          middleName: null,
          lastName: 'Aliyu',
        },
      ],
    });
    await t.get(`/me/classes/${ss2.id}/students`).expect(200);
    // Not theirs, unknown, or ended: never confirm the class exists.
    await t.get(`/me/classes/${ss3.id}/students`).expect(404);
    await t.get('/me/classes/6f1c1e9e-8f7a-4b5c-9d2e-0a1b2c3d4e5f/students').expect(404);
    await api(app, await loginAs(bello))
      .get(`/me/classes/${ss1.id}/students`)
      .expect(404);
    const assignment = await prisma.teachingAssignment.findFirstOrThrow({
      where: { teacherId: okafor.teacherId },
    });
    await api(app, cookie).post(`/teaching-assignments/${assignment.id}/end`).expect(200);
    await t.get(`/me/classes/${ss1.id}/students`).expect(404);
    await api(app, cookie).get(`/me/classes/${ss1.id}/students`).expect(403);
  });
});
