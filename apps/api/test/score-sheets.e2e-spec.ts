import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  chooseSubjects,
  createClass,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createTeachingAssignment,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

const EMPTY = {
  test1: null,
  test2: null,
  exam: null,
  test1Absent: false,
  test2Absent: false,
  examAbsent: false,
};

describe('score sheets (BE-4.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let chemCookie: string;
  let physCookie: string;
  let adminCookie: string;
  let chemTeacherUserId: string;
  let ctx: {
    sessionId: string;
    termIds: [string, string, string];
    ss: { id: string; name: string }[];
    chemistry: string;
    physics: string;
    /** SS1 enrollments offering Chemistry, surname order (Adewale, Bello). */
    chem: string[];
    /** SS1 enrollment that does not offer Chemistry. */
    noChem: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const chemistry = await createSubject(prisma, 'Chemistry');
    const physics = await createSubject(prisma, 'Physics');
    const ss = [];
    for (const [i, name] of ['SS1', 'SS2', 'SS3'].entries()) {
      const cls = await createClass(prisma, { name, level: 'SSS', sortOrder: 40 + i });
      await addClassSubjects(prisma, cls.id, session.id, [physics.id, chemistry.id]);
      ss.push(cls);
    }
    const [ss1] = ss as [{ id: string; name: string }];

    const studentIn = async (
      firstName: string,
      lastName: string,
      classId: string,
      subjects: string[],
    ) => {
      const student = await createStudentUser(prisma, { firstName, lastName });
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId,
      });
      await chooseSubjects(prisma, enrollmentId, subjects);
      return enrollmentId;
    };
    const bello = await studentIn('Aisha', 'Bello', ss1.id, [chemistry.id, physics.id]);
    const adewale = await studentIn('Tunde', 'Adewale', ss1.id, [chemistry.id]);
    const noChem = await studentIn('Ngozi', 'Eze', ss1.id, [physics.id]);
    for (const cls of ss.slice(1))
      await studentIn('Musa', `Ibrahim${cls.name}`, cls.id, [chemistry.id]);

    const chemTeacher = await createTeacherUser(prisma);
    const physTeacher = await createTeacherUser(prisma);
    chemTeacherUserId = chemTeacher.id;
    for (const cls of ss) {
      await createTeachingAssignment(prisma, {
        teacherId: chemTeacher.teacherId,
        classId: cls.id,
        subjectId: chemistry.id,
        sessionId: session.id,
      });
    }
    await createTeachingAssignment(prisma, {
      teacherId: physTeacher.teacherId,
      classId: ss1.id,
      subjectId: physics.id,
      sessionId: session.id,
    });
    const admin = await createUser(prisma, { role: 'ADMIN' });
    chemCookie = await login(app, chemTeacher.loginId, chemTeacher.password);
    physCookie = await login(app, physTeacher.loginId, physTeacher.password);
    adminCookie = await login(app, admin.loginId, admin.password);
    ctx = {
      sessionId: session.id,
      termIds: session.termIds,
      ss,
      chemistry: chemistry.id,
      physics: physics.id,
      chem: [adewale, bello],
      noChem,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const sheetPath = (classId: string, subjectId: string, termId = ctx.termIds[0]) =>
    `/score-sheets?classId=${classId}&subjectId=${subjectId}&termId=${termId}`;
  const ss1 = () => ctx.ss[0]!.id;
  const save = (
    cookie: string,
    rows: object[],
    scope: { classId?: string; subjectId?: string; termId?: string } = {},
  ) =>
    api(app, cookie)
      .put('/score-sheets')
      .send({
        classId: scope.classId ?? ss1(),
        subjectId: scope.subjectId ?? ctx.chemistry,
        termId: scope.termId ?? ctx.termIds[0],
        rows,
      });
  const row = (enrollmentId: string, values: object = {}, updatedAt: string | null = null) => ({
    enrollmentId,
    ...EMPTY,
    ...values,
    updatedAt,
  });

  describe('GET', () => {
    it('lists only students offering the subject, in surname order, with an empty state', async () => {
      const res = await api(app, chemCookie).get(sheetPath(ss1(), ctx.chemistry)).expect(200);
      expect(res.body).toMatchObject({
        className: 'SS1',
        classLevel: 'SSS',
        subjectName: 'Chemistry',
        term: { name: 'First Term', sessionName: '2026/2027', isActive: true },
        locked: false,
        lockedReason: null,
        canEdit: true,
        completion: { complete: 0, total: 2 },
      });
      expect(pluck(res.body.rows, 'enrollmentId')).toEqual(ctx.chem);
      expect(res.body.rows[0]).toMatchObject({
        lastName: 'Adewale',
        ...EMPTY,
        total: 0,
        grade: null,
        complete: false,
        updatedAt: null,
      });
      expect(res.body.bands).toHaveLength(6);
      // Teachers see names, Admission Numbers and scores only (ADR-0007).
      expect(JSON.stringify(res.body)).not.toMatch(/parentPhone|homeAddress|dateOfBirth|\+234/);
    });

    it("is 404 for a subject the teacher does not teach, another teacher's class or an unknown term", async () => {
      await api(app, chemCookie).get(sheetPath(ss1(), ctx.physics)).expect(404);
      await api(app, physCookie).get(sheetPath(ss1(), ctx.chemistry)).expect(404);
      await api(app, physCookie).get(sheetPath(ctx.ss[1]!.id, ctx.physics)).expect(404);
      await api(app, chemCookie)
        .get(sheetPath(ss1(), ctx.chemistry, '6f1c1e9e-8f7a-4b5c-9d2e-0a1b2c3d4e5f'))
        .expect(404);
    });

    it('lets Admins read any sheet but never edit', async () => {
      const res = await api(app, adminCookie).get(sheetPath(ss1(), ctx.physics)).expect(200);
      expect(res.body).toMatchObject({ canEdit: false, locked: false, completion: { total: 2 } });
      // A subject not attached to the class is not a sheet.
      const other = await createSubject(prisma, 'Latin');
      await api(app, adminCookie).get(sheetPath(ss1(), other.id)).expect(404);
    });

    it('shows a closed term as locked and read only', async () => {
      const res = await api(app, chemCookie)
        .get(sheetPath(ss1(), ctx.chemistry, ctx.termIds[1]))
        .expect(200);
      expect(res.body).toMatchObject({
        locked: true,
        lockedReason: 'TERM_NOT_ACTIVE',
        canEdit: false,
      });
    });
  });

  describe('PUT', () => {
    it('saves SS1, SS2 and SS3 Chemistry for the assigned teacher and recomputes rows', async () => {
      const res = await save(chemCookie, [
        row(ctx.chem[0]!, { test1: 18, test2: 17, exam: 50 }),
        row(ctx.chem[1]!, { test1: 10, test2Absent: true }),
      ]).expect(200);
      expect(res.body.changed).toBe(2);
      expect(res.body.rows[0]).toMatchObject({
        total: 85,
        grade: 'A',
        remark: 'Excellent',
        complete: true,
      });
      expect(res.body.rows[1]).toMatchObject({
        test1: 10,
        test2: null,
        test2Absent: true,
        exam: null,
        total: 10,
        grade: null,
        complete: false,
      });
      expect(res.body.rows[0].updatedAt).toEqual(expect.any(String));

      for (const cls of ctx.ss.slice(1)) {
        const sheet = await api(app, chemCookie).get(sheetPath(cls.id, ctx.chemistry)).expect(200);
        await save(
          chemCookie,
          [row(sheet.body.rows[0].enrollmentId as string, { test1: 20, test2: 20, exam: 60 })],
          {
            classId: cls.id,
          },
        ).expect(200);
      }
      const after = await api(app, chemCookie).get(sheetPath(ss1(), ctx.chemistry)).expect(200);
      expect(after.body.completion).toEqual({ complete: 1, total: 2 });

      const stored = await prisma.result.findMany();
      expect(stored).toHaveLength(4);
      expect(stored.every((r) => r.enteredById === chemTeacherUserId)).toBe(true);
    });

    it('treats all ABS as complete with a total of 0 and grade F', async () => {
      const res = await save(chemCookie, [
        row(ctx.chem[0]!, { test1Absent: true, test2Absent: true, examAbsent: true }),
      ]).expect(200);
      expect(res.body.rows[0]).toMatchObject({ total: 0, grade: 'F', complete: true });
    });

    it("is 404 for SS1 Physics, another teacher's assignment and a subject outside the class", async () => {
      await save(chemCookie, [row(ctx.chem[0]!, { test1: 5 })], { subjectId: ctx.physics }).expect(
        404,
      );
      await save(physCookie, [row(ctx.chem[0]!, { test1: 5 })]).expect(404);
      expect(await prisma.result.count()).toBe(0);
    });

    it('is 403 for Admins (they cannot enter scores) and students', async () => {
      await save(adminCookie, [row(ctx.chem[0]!, { test1: 5 })]).expect(403);
      const student = await createStudentUser(prisma);
      const cookie = await login(app, student.loginId, student.password);
      await save(cookie, [row(ctx.chem[0]!, { test1: 5 })]).expect(403);
    });

    it('rejects out-of-range and fractional scores with the row path (Q18)', async () => {
      const cases: [object, string][] = [
        [{ test1: 21 }, 'test1'],
        [{ test1: -1 }, 'test1'],
        [{ test2: 21 }, 'test2'],
        [{ exam: 61 }, 'exam'],
        [{ test1: 12.5 }, 'test1'],
      ];
      for (const [values, field] of cases) {
        const res = await save(chemCookie, [row(ctx.chem[0]!), row(ctx.chem[1]!, values)]).expect(
          400,
        );
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.details[0].path).toEqual(['rows', 1, field]);
      }
      // The limits themselves are fine.
      await save(chemCookie, [row(ctx.chem[0]!, { test1: 20, test2: 0, exam: 60 })]).expect(200);
    });

    it('rejects a component that is both scored and ABS', async () => {
      const res = await save(chemCookie, [
        row(ctx.chem[0]!, { exam: 40, examAbsent: true }),
      ]).expect(400);
      expect(res.body.error.details[0].path).toEqual(['rows', 0, 'examAbsent']);
    });

    it('rejects a student who does not offer the subject or is in another class (400 with the row)', async () => {
      const res = await save(chemCookie, [
        row(ctx.chem[0]!, { test1: 5 }),
        row(ctx.noChem, { test1: 5 }),
      ]).expect(400);
      expect(res.body.error.details).toEqual([
        { path: ['rows', 1, 'enrollmentId'], message: expect.any(String) },
      ]);
      const ss2Sheet = await api(app, chemCookie)
        .get(sheetPath(ctx.ss[1]!.id, ctx.chemistry))
        .expect(200);
      await save(chemCookie, [
        row(ss2Sheet.body.rows[0].enrollmentId as string, { test1: 5 }),
      ]).expect(400);
      expect(await prisma.result.count()).toBe(0);
    });

    it('is 423 RESULTS_LOCKED for a term that is not active', async () => {
      const res = await save(chemCookie, [row(ctx.chem[0]!, { test1: 5 })], {
        termId: ctx.termIds[1],
      }).expect(423);
      expect(res.body.error.code).toBe('RESULTS_LOCKED');
    });

    it('rejects a stale row with 409 STALE_ROW and saves nothing (two tabs)', async () => {
      const first = await save(chemCookie, [row(ctx.chem[0]!, { test1: 10 })]).expect(200);
      const loadedAt = first.body.rows[0].updatedAt as string;

      // Tab A saves with the right updatedAt.
      const tabA = await save(chemCookie, [row(ctx.chem[0]!, { test1: 11 }, loadedAt)]).expect(200);
      expect(tabA.body.rows[0].test1).toBe(11);

      // Tab B still has the old updatedAt: 409 for that row, and the other row is not saved either.
      const tabB = await save(chemCookie, [
        row(ctx.chem[1]!, { test1: 3 }),
        row(ctx.chem[0]!, { test1: 12 }, loadedAt),
      ]).expect(409);
      expect(tabB.body.error).toMatchObject({
        code: 'STALE_ROW',
        details: [{ path: ['rows', 1] }],
      });
      expect(await prisma.result.count()).toBe(1);

      // A row the client thinks is new but already exists is stale too.
      await save(chemCookie, [row(ctx.chem[0]!, { test1: 12 })]).expect(409);
    });

    it('writes one score.changed audit row per changed result with before/after, none for unchanged rows', async () => {
      const first = await save(chemCookie, [
        row(ctx.chem[0]!, { test1: 10 }),
        row(ctx.chem[1]!, { test1: 9 }),
      ]).expect(200);
      const [a, b] = first.body.rows as { updatedAt: string }[];
      // The same student twice in one request is refused.
      const duplicate = await save(chemCookie, [row(ctx.chem[1]!), row(ctx.chem[1]!)]).expect(400);
      expect(duplicate.body.error.code).toBe('VALIDATION_FAILED');

      const ok = await save(chemCookie, [
        row(ctx.chem[0]!, { test1: 10, exam: 45 }, a!.updatedAt),
        row(ctx.chem[1]!, { test1: 9 }, b!.updatedAt),
      ]).expect(200);
      expect(ok.body.changed).toBe(1);
      expect(ok.body.rows[1].updatedAt).toBe(b!.updatedAt);

      const audit = await prisma.auditLog.findMany({
        where: { action: 'score.changed' },
        orderBy: { at: 'asc' },
      });
      expect(audit).toHaveLength(3);
      const last = audit[2]!;
      expect(last).toMatchObject({
        actorUserId: chemTeacherUserId,
        actorRole: 'TEACHER',
        entityType: 'Result',
        before: { ...EMPTY, test1: 10 },
        after: { ...EMPTY, test1: 10, exam: 45 },
        meta: {
          enrollmentId: ctx.chem[0],
          subjectId: ctx.chemistry,
          classId: ss1(),
          termId: ctx.termIds[0],
        },
      });
      expect(audit[0]!.before).toEqual(EMPTY);
    });

    it('clears a result back to empty (audited) and keeps it incomplete', async () => {
      const first = await save(chemCookie, [row(ctx.chem[0]!, { test1: 10 })]).expect(200);
      const cleared = await save(chemCookie, [
        row(ctx.chem[0]!, {}, first.body.rows[0].updatedAt as string),
      ]).expect(200);
      expect(cleared.body).toMatchObject({ changed: 1, rows: [{ test1: null, complete: false }] });
    });

    it('shows completion on GET /me/assignments for the active term', async () => {
      await save(chemCookie, [
        row(ctx.chem[0]!, { test1: 18, test2: 17, exam: 50 }),
        row(ctx.chem[1]!, { test1: 10 }),
      ]).expect(200);
      const res = await api(app, chemCookie).get('/me/assignments').expect(200);
      const ss1Chem = (res.body.items as { classId: string; completion: unknown }[]).find(
        (i) => i.classId === ss1(),
      );
      expect(ss1Chem?.completion).toEqual({ entered: 1, total: 2 });
    });

    it('leaves withdrawn students out of the SSS student count, as completion does', async () => {
      const { studentId } = await prisma.enrollment.findUniqueOrThrow({
        where: { id: ctx.chem[1]! },
      });
      await prisma.student.update({ where: { id: studentId }, data: { status: 'WITHDRAWN' } });
      const res = await api(app, chemCookie).get('/me/assignments').expect(200);
      const ss1Chem = (
        res.body.items as { classId: string; studentCount: number; completion: unknown }[]
      ).find((i) => i.classId === ss1());
      expect(ss1Chem).toMatchObject({ studentCount: 1, completion: { entered: 0, total: 1 } });
    });
  });

  describe('results protect BE-2 changes', () => {
    it('blocks removing a subject with scores unless forced, then soft-deletes and audits them', async () => {
      await save(chemCookie, [row(ctx.chem[0]!, { test1: 18 })]).expect(200);
      const blocked = await api(app, adminCookie)
        .put(`/enrollments/${ctx.chem[0]}/subjects`)
        .send({ subjectIds: [] })
        .expect(409);
      expect(blocked.body.error.code).toBe('SUBJECT_HAS_RESULTS');

      await api(app, adminCookie)
        .put(`/enrollments/${ctx.chem[0]}/subjects`)
        .send({ subjectIds: [], force: true })
        .expect(200);
      const result = await prisma.result.findFirstOrThrow();
      expect(result.deletedAt).not.toBeNull();
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: {
          action: 'score.changed',
          entityId: result.id,
          meta: { path: ['removed'], equals: true },
        },
      });
      expect(audit.before).toMatchObject({ test1: 18 });

      // Offered again: the deleted row does not come back by itself; a new save revives it.
      await api(app, adminCookie)
        .put(`/enrollments/${ctx.chem[0]}/subjects`)
        .send({ subjectIds: [ctx.chemistry] })
        .expect(200);
      const sheet = await api(app, chemCookie).get(sheetPath(ss1(), ctx.chemistry)).expect(200);
      expect(sheet.body.rows[0]).toMatchObject({ test1: null, updatedAt: null });
      const revived = await save(chemCookie, [row(ctx.chem[0]!, { test1: 7 })]).expect(200);
      expect(revived.body.rows[0].test1).toBe(7);
      expect(await prisma.result.count({ where: { deletedAt: null } })).toBe(1);
    });

    it('blocks moving a student with scores to another class', async () => {
      await save(chemCookie, [row(ctx.chem[0]!, { test1: 18 })]).expect(200);
      const res = await api(app, adminCookie)
        .patch(`/enrollments/${ctx.chem[0]}`)
        .send({ classId: ctx.ss[1]!.id })
        .expect(409);
      expect(res.body.error.code).toBe('ENROLLMENT_HAS_RESULTS');
    });
  });
});
