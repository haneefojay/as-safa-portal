import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  FULL_CONDUCT,
  addClassSubjects,
  chooseSubjects,
  createClass,
  createClassTeacher,
  createDepartment,
  createSession,
  createSignedClassTeacher,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createTeachingAssignment,
  createUser,
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, CSRF, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('session rollover (BE-7.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let cookie: string;
  let s: Awaited<ReturnType<typeof buildSchool>>;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
    s = await buildSchool();
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * 2026/2027 (current) with six students and 2027/2028 created empty. Ada (JSS1) and Efe
   * (SS3) have published First Term results (with Ben, the rest of JSS1).
   */
  async function buildSchool() {
    const from = await createSession(prisma, { current: true });
    const to = await createSession(prisma, { startYear: 2027 });
    const earlier = await createSession(prisma, { startYear: 2025 });
    const cls = async (name: string, level: 'JSS' | 'SSS', sortOrder: number) =>
      createClass(prisma, { name, level, sortOrder });
    const jss1 = await cls('JSS1', 'JSS', 70);
    const jss2 = await cls('JSS2', 'JSS', 80);
    const jss3 = await cls('JSS3', 'JSS', 90);
    const ss1 = await cls('SS1', 'SSS', 100);
    const ss2 = await cls('SS2', 'SSS', 110);
    const ss3 = await cls('SS3', 'SSS', 120);
    const science = await createDepartment(prisma, 'Science');
    const maths = await createSubject(prisma, 'Mathematics');
    const physics = await createSubject(prisma, 'Physics');
    for (const c of [jss1, jss3, ss3]) await addClassSubjects(prisma, c.id, from.id, [maths.id]);
    await addClassSubjects(prisma, ss1.id, from.id, [maths.id, physics.id]);
    await addClassSubjects(prisma, ss2.id, from.id, [maths.id]);

    const student = (lastName: string) => createStudentUser(prisma, { lastName });
    const people = {
      ada: await student('Adewale'),
      ben: await student('Bello'),
      chi: await student('Chukwu'),
      dayo: await student('Dada'),
      efe: await student('Efe'),
      femi: await student('Fashola'),
    };
    const at = (who: keyof typeof people, classId: string, departmentId?: string) =>
      enroll(prisma, {
        studentId: people[who].studentId,
        sessionId: from.id,
        classId,
        departmentId,
      });
    const e = {
      ada: await at('ada', jss1.id),
      ben: await at('ben', jss1.id),
      chi: await at('chi', jss3.id),
      dayo: await at('dayo', ss1.id, science.id),
      efe: await at('efe', ss3.id, science.id),
      femi: await at('femi', ss2.id, science.id),
    };
    await chooseSubjects(prisma, e.dayo, [maths.id, physics.id]);
    await chooseSubjects(prisma, e.efe, [maths.id]);

    const firstTerm = from.termIds[0];
    for (const enrollmentId of [e.ada, e.ben, e.efe]) {
      await prisma.result.create({
        data: {
          enrollmentId,
          subjectId: maths.id,
          termId: firstTerm,
          test1: 15,
          test2: 15,
          exam: 40,
          enteredById: admin.id,
          updatedById: admin.id,
        },
      });
      await prisma.termComment.create({
        data: {
          enrollmentId,
          termId: firstTerm,
          classTeacherComment: 'Good.',
          classTeacherCommentAt: new Date(),
          ...FULL_CONDUCT,
        },
      });
    }
    for (const classId of [jss1.id, ss3.id]) {
      // Publishing needs a signed class teacher; the role ends straight after, so the
      // copy-from tests below start with no class teachers.
      const { assignmentId } = await createSignedClassTeacher(prisma, {
        classId,
        sessionId: from.id,
      });
      await api(app, cookie)
        .post(`/classes/${classId}/terms/${firstTerm}/publish`)
        .set('Idempotency-Key', randomUUID())
        .send({ notifyParents: false })
        .expect(200);
      await prisma.classTeacherAssignment.update({
        where: { id: assignmentId },
        data: { endedAt: new Date() },
      });
    }
    return {
      from,
      to,
      earlier,
      jss1,
      jss2,
      jss3,
      ss1,
      ss2,
      ss3,
      science,
      maths,
      people,
      e,
      firstTerm,
    };
  }

  const preview = (toSessionId = s.to.id) =>
    api(app, cookie).get(`/sessions/${s.from.id}/rollover/preview?toSessionId=${toSessionId}`);
  const rollover = (key: string | null = randomUUID(), toSessionId = s.to.id) => {
    const req = api(app, cookie).post(`/sessions/${s.from.id}/rollover`);
    if (key) req.set('Idempotency-Key', key);
    return req.send({ toSessionId });
  };
  const decideAll = () =>
    api(app, cookie)
      .put(`/sessions/${s.from.id}/promotion`)
      .send({
        decisions: [
          { enrollmentId: s.e.ada, outcome: 'PROMOTED', nextClassId: s.jss2.id },
          { enrollmentId: s.e.ben, outcome: 'REPEATED' },
          { enrollmentId: s.e.chi, outcome: 'PROMOTED', nextClassId: s.ss1.id },
          { enrollmentId: s.e.dayo, outcome: 'PROMOTED', nextClassId: s.ss2.id },
          { enrollmentId: s.e.efe, outcome: 'GRADUATED' },
          { enrollmentId: s.e.femi, outcome: 'WITHDRAWN' },
        ],
      })
      .expect(200);
  const targetEnrollment = (who: keyof typeof s.people) =>
    prisma.enrollment.findUnique({
      where: {
        studentId_sessionId: { studentId: s.people[who].studentId, sessionId: s.to.id },
      },
      include: { schoolClass: true, subjects: true },
    });

  it('blocks until every student has a decision, and needs an Idempotency-Key', async () => {
    const before = await preview().expect(200);
    expect(before.body).toMatchObject({ total: 6, decided: 0, canApply: false });
    expect(before.body.missing).toHaveLength(6);

    await rollover(null).expect(400);
    const blocked = await rollover().expect(409);
    expect(blocked.body.error.code).toBe('PROMOTION_DECISIONS_MISSING');
    expect(blocked.body.error.details).toHaveLength(6);
    expect(await prisma.enrollment.count({ where: { sessionId: s.to.id } })).toBe(0);
  });

  it('refuses a target session that is unknown, the same or earlier', async () => {
    await preview(s.from.id).expect(400);
    await preview(s.earlier.id).expect(400);
    await preview(randomUUID()).expect(400);
    await api(app, cookie)
      .get(`/sessions/${randomUUID()}/rollover/preview?toSessionId=${s.to.id}`)
      .expect(404);
    await decideAll();
    await rollover(randomUUID(), s.earlier.id).expect(400);
  });

  it('applies every decision, keeps history, and does nothing the second time', async () => {
    await decideAll();
    const ready = await preview().expect(200);
    expect(ready.body).toMatchObject({
      total: 6,
      decided: 6,
      alreadyApplied: 0,
      graduated: 1,
      withdrawn: 1,
      needsDepartment: 1,
      missing: [],
      conflicts: [],
      canApply: true,
    });
    expect(ready.body.nextClasses).toEqual([
      { classId: s.jss1.id, className: 'JSS1', promoted: 0, repeated: 1, total: 1 },
      { classId: s.jss2.id, className: 'JSS2', promoted: 1, repeated: 0, total: 1 },
      { classId: s.ss1.id, className: 'SS1', promoted: 1, repeated: 0, total: 1 },
      { classId: s.ss2.id, className: 'SS2', promoted: 1, repeated: 0, total: 1 },
    ]);

    const key = randomUUID();
    const run = await rollover(key).expect(200);
    expect(run.body).toEqual({
      fromSessionId: s.from.id,
      toSessionId: s.to.id,
      applied: 6,
      enrollmentsCreated: 4,
      alreadyEnrolled: 0,
      graduated: 1,
      withdrawn: 1,
      needsDepartment: 1,
      skipped: 0,
    });

    // Source enrollments are completed, never moved.
    const source = await prisma.enrollment.findMany({ where: { sessionId: s.from.id } });
    expect(source.map((e) => e.status)).toEqual(Array(6).fill('COMPLETED'));
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: s.e.ada } })).classId).toBe(
      s.jss1.id,
    );

    expect((await targetEnrollment('ada'))?.schoolClass.name).toBe('JSS2');
    expect((await targetEnrollment('ben'))?.schoolClass.name).toBe('JSS1');
    // JSS3 → SS1: no department to copy; the Admin sets it later.
    expect(await targetEnrollment('chi')).toMatchObject({ classId: s.ss1.id, departmentId: null });
    // SS1 → SS2: department copied, subjects chosen again.
    expect(await targetEnrollment('dayo')).toMatchObject({
      classId: s.ss2.id,
      departmentId: s.science.id,
      subjects: [],
    });
    expect(await targetEnrollment('efe')).toBeNull();
    expect(await targetEnrollment('femi')).toBeNull();

    const efe = await prisma.student.findUniqueOrThrow({
      where: { id: s.people.efe.studentId },
      include: { user: true },
    });
    expect([efe.status, efe.user.status]).toEqual(['GRADUATED', 'ACTIVE']);
    const femi = await prisma.student.findUniqueOrThrow({
      where: { id: s.people.femi.studentId },
      include: { user: true },
    });
    expect([femi.status, femi.user.status]).toEqual(['WITHDRAWN', 'REVOKED']);
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set(CSRF)
      .send({ loginId: s.people.femi.loginId, password: s.people.femi.password })
      .expect(401);

    // The graduate still logs in and sees old published results (Q17).
    const efeCookie = await login(app, s.people.efe.loginId, s.people.efe.password);
    const efeResults = await api(app, efeCookie).get('/me/results').expect(200);
    expect(JSON.stringify(efeResults.body)).toContain(s.firstTerm);
    await api(app, efeCookie).get(`/me/results/${s.firstTerm}`).expect(200);

    // A promoted student's past results and report card still load.
    const adaCookie = await login(app, s.people.ada.loginId, s.people.ada.password);
    await api(app, adaCookie).get(`/me/results/${s.firstTerm}`).expect(200);
    await api(app, cookie).get(`/report-cards/${s.e.ada}/${s.firstTerm}`).expect(200);
    const review = await api(app, cookie)
      .get(`/classes/${s.jss1.id}/terms/${s.firstTerm}/review`)
      .expect(200);
    expect(JSON.stringify(review.body)).toContain('Adewale');

    // Audit: one summary row per source class, plus per-student rows.
    const audit = await prisma.auditLog.findMany({ where: { action: 'promotion.applied' } });
    expect(audit).toHaveLength(5);
    expect(await prisma.auditLog.count({ where: { action: 'enrollment.changed' } })).toBe(10);
    expect(
      await prisma.auditLog.count({ where: { action: 'user.revoked', entityId: femi.id } }),
    ).toBe(1);

    // Same key: the stored answer. New key: nothing left to apply.
    expect((await rollover(key).expect(200)).body).toEqual(run.body);
    const second = await rollover().expect(200);
    expect(second.body).toMatchObject({ applied: 0, enrollmentsCreated: 0, skipped: 6 });
    expect(await prisma.enrollment.count({ where: { sessionId: s.to.id } })).toBe(4);
    const after = await preview().expect(200);
    expect(after.body).toMatchObject({ alreadyApplied: 6, nextClasses: [], canApply: true });

    // Applied decisions are final.
    await api(app, cookie)
      .put(`/sessions/${s.from.id}/promotion`)
      .send({ decisions: [{ enrollmentId: s.e.ada, outcome: 'REPEATED' }] })
      .expect(409);
  });

  it('lists conflicts with existing target enrollments; the same class is not a conflict', async () => {
    await decideAll();
    // Chi was already put in JSS3 for 2027/2028; Ben is already in JSS1 (matches REPEATED).
    await enroll(prisma, {
      studentId: s.people.chi.studentId,
      sessionId: s.to.id,
      classId: s.jss3.id,
    });
    await enroll(prisma, {
      studentId: s.people.ben.studentId,
      sessionId: s.to.id,
      classId: s.jss1.id,
    });

    const blocked = await preview().expect(200);
    expect(blocked.body.canApply).toBe(false);
    expect(blocked.body.conflicts).toEqual([
      expect.objectContaining({
        enrollmentId: s.e.chi,
        existingClassName: 'JSS3',
        message: expect.stringContaining('already in JSS3 for 2027/2028'),
      }),
    ]);
    const refused = await rollover().expect(409);
    expect(refused.body.error.code).toBe('ROLLOVER_CONFLICT');

    // The Admin moves Chi to SS1 in the new session; now it is the same class.
    await prisma.enrollment.updateMany({
      where: { studentId: s.people.chi.studentId, sessionId: s.to.id },
      data: { classId: s.ss1.id },
    });
    const run = await rollover().expect(200);
    expect(run.body).toMatchObject({ applied: 6, enrollmentsCreated: 2, alreadyEnrolled: 2 });
    expect(await prisma.enrollment.count({ where: { sessionId: s.to.id } })).toBe(4);
  });

  it('reports a student withdrawn after their decision as a conflict', async () => {
    await decideAll();
    await prisma.student.update({
      where: { id: s.people.ada.studentId },
      data: { status: 'WITHDRAWN' },
    });
    const blocked = await preview().expect(200);
    expect(pluck(blocked.body.conflicts, 'message')).toEqual([
      expect.stringContaining('no longer active'),
    ]);
  });

  it('copies teaching assignments and class teachers to the new session', async () => {
    const t1 = await createTeacherUser(prisma);
    const t2 = await createTeacherUser(prisma);
    const english = await createSubject(prisma, 'English');
    await addClassSubjects(prisma, s.jss1.id, s.from.id, [english.id]);
    await createTeachingAssignment(prisma, {
      teacherId: t1.teacherId,
      classId: s.jss1.id,
      subjectId: s.maths.id,
      sessionId: s.from.id,
    });
    await createTeachingAssignment(prisma, {
      teacherId: t2.teacherId,
      classId: s.jss1.id,
      subjectId: english.id,
      sessionId: s.from.id,
    });
    await createTeachingAssignment(prisma, {
      teacherId: t1.teacherId,
      classId: s.ss3.id,
      subjectId: s.maths.id,
      sessionId: s.from.id,
    });
    await createClassTeacher(prisma, {
      teacherId: t1.teacherId,
      classId: s.jss1.id,
      sessionId: s.from.id,
    });
    await createClassTeacher(prisma, {
      teacherId: t1.teacherId,
      classId: s.jss2.id,
      sessionId: s.from.id,
    });
    await prisma.teacher.update({ where: { id: t2.teacherId }, data: { status: 'LEFT' } });
    // New session: JSS1 offers Mathematics and English; SS3 has no subjects yet; JSS2 already
    // has a class teacher.
    await addClassSubjects(prisma, s.jss1.id, s.to.id, [s.maths.id, english.id]);
    await createClassTeacher(prisma, {
      teacherId: t2.teacherId,
      classId: s.jss2.id,
      sessionId: s.to.id,
    });

    const path = `/sessions/${s.to.id}/assignments/copy-from`;
    const copied = await api(app, cookie).post(path).send({ fromSessionId: s.from.id }).expect(200);
    expect(copied.body.teachingAssignmentsCopied).toBe(1);
    expect(copied.body.classTeachersCopied).toBe(1);
    expect(copied.body.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'TEACHING',
          subjectName: 'English',
          reason: 'TEACHER_LEFT',
        }),
        expect.objectContaining({
          kind: 'TEACHING',
          className: 'SS3',
          reason: 'SUBJECT_NOT_IN_CLASS',
        }),
        expect.objectContaining({
          kind: 'CLASS_TEACHER',
          className: 'JSS2',
          reason: 'ALREADY_ASSIGNED',
        }),
      ]),
    );
    expect(copied.body.skipped).toHaveLength(3);
    expect(
      await prisma.teachingAssignment.count({ where: { sessionId: s.to.id, endedAt: null } }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'assignment.created',
          meta: { path: ['copiedFromSessionId'], equals: s.from.id },
        },
      }),
    ).toBe(1);

    // Running it again copies nothing new.
    const again = await api(app, cookie).post(path).send({ fromSessionId: s.from.id }).expect(200);
    expect(again.body).toMatchObject({ teachingAssignmentsCopied: 0, classTeachersCopied: 0 });

    await api(app, cookie).post(path).send({ fromSessionId: s.to.id }).expect(400);
    await api(app, cookie).post(path).send({ fromSessionId: randomUUID() }).expect(400);
    await api(app, cookie)
      .post(`/sessions/${randomUUID()}/assignments/copy-from`)
      .send({ fromSessionId: s.from.id })
      .expect(404);
  });

  it('is for Admins only', async () => {
    const teacher = await createTeacherUser(prisma);
    const c = await login(app, teacher.loginId, teacher.password);
    await api(app, c)
      .get(`/sessions/${s.from.id}/rollover/preview?toSessionId=${s.to.id}`)
      .expect(403);
    await api(app, c)
      .post(`/sessions/${s.from.id}/rollover`)
      .set('Idempotency-Key', randomUUID())
      .send({ toSessionId: s.to.id })
      .expect(403);
    await api(app, c)
      .post(`/sessions/${s.to.id}/assignments/copy-from`)
      .send({ fromSessionId: s.from.id })
      .expect(403);
  });
});
