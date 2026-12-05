import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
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

interface PromotionRow {
  enrollmentId: string;
  lastName: string;
  thirdTermAverage: number | null;
  suggestion: { outcome: string; nextClassId: string | null; nextClassName: string | null };
  decision: { outcome: string; nextClassId: string | null; appliedAt: string | null } | null;
}

describe('promotion decisions (BE-7.1)', () => {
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

  async function buildSchool() {
    const session = await createSession(prisma, { current: true });
    const other = await createSession(prisma, { startYear: 2025 });
    const jss1 = await createClass(prisma, { name: 'JSS1', level: 'JSS', sortOrder: 70 });
    const jss2 = await createClass(prisma, { name: 'JSS2', level: 'JSS', sortOrder: 80 });
    const ss3 = await createClass(prisma, { name: 'SS3', level: 'SSS', sortOrder: 120 });
    const closed = await createClass(prisma, { name: 'JSS9', level: 'JSS', sortOrder: 5 });
    await prisma.schoolClass.update({ where: { id: closed.id }, data: { isActive: false } });
    const maths = await createSubject(prisma, 'Mathematics');
    const english = await createSubject(prisma, 'English');
    await addClassSubjects(prisma, jss1.id, session.id, [maths.id, english.id]);

    const ada = await createStudentUser(prisma, { lastName: 'Adewale' });
    const ben = await createStudentUser(prisma, { lastName: 'Bello' });
    const chi = await createStudentUser(prisma, { lastName: 'Chukwu' });
    const dayo = await createStudentUser(prisma, { lastName: 'Dada' });
    const left = await createStudentUser(prisma, { lastName: 'Eze', status: 'WITHDRAWN' });
    const e = {
      ada: await enroll(prisma, {
        studentId: ada.studentId,
        sessionId: session.id,
        classId: jss1.id,
      }),
      ben: await enroll(prisma, {
        studentId: ben.studentId,
        sessionId: session.id,
        classId: jss1.id,
      }),
      chi: await enroll(prisma, {
        studentId: chi.studentId,
        sessionId: session.id,
        classId: jss1.id,
      }),
      dayo: await enroll(prisma, {
        studentId: dayo.studentId,
        sessionId: session.id,
        classId: ss3.id,
      }),
      left: await enroll(prisma, {
        studentId: left.studentId,
        sessionId: session.id,
        classId: jss1.id,
      }),
      adaLastYear: await enroll(prisma, {
        studentId: ada.studentId,
        sessionId: other.id,
        classId: jss1.id,
      }),
    };
    // Third term: Ada 70 and 50 (average 60); Ben has only Mathematics complete (70).
    const third = session.termIds[2];
    const score = (enrollmentId: string, subjectId: string, exam: number | null) => ({
      enrollmentId,
      subjectId,
      termId: third,
      test1: 15,
      test2: 15,
      exam,
      enteredById: admin.id,
      updatedById: admin.id,
    });
    await prisma.result.createMany({
      data: [
        score(e.ada, maths.id, 40),
        score(e.ada, english.id, 20),
        score(e.ben, maths.id, 40),
        score(e.ben, english.id, null),
      ],
    });
    return { session, other, jss1, jss2, ss3, closed, e };
  }

  const base = () => `/sessions/${s.session.id}/promotion`;
  const getClass = async (classId: string) =>
    (await api(app, cookie).get(`${base()}?classId=${classId}`).expect(200)).body as {
      total: number;
      decided: number;
      applied: number;
      students: PromotionRow[];
    };
  const byName = (rows: PromotionRow[], lastName: string) =>
    rows.find((r) => r.lastName === lastName)!;
  const save = (decisions: object[]) => api(app, cookie).put(base()).send({ decisions });

  it('lists students with a suggested class and the third term average for reference', async () => {
    const jss1 = await getClass(s.jss1.id);
    expect(pluck(jss1.students, 'lastName')).toEqual(['Adewale', 'Bello', 'Chukwu']);
    expect(jss1).toMatchObject({ total: 3, decided: 0, applied: 0 });
    expect(byName(jss1.students, 'Adewale')).toMatchObject({
      thirdTermAverage: 60,
      suggestion: { outcome: 'PROMOTED', nextClassId: s.jss2.id, nextClassName: 'JSS2' },
      decision: null,
    });
    expect(byName(jss1.students, 'Bello').thirdTermAverage).toBe(70);
    expect(byName(jss1.students, 'Chukwu').thirdTermAverage).toBeNull();

    const ss3 = await getClass(s.ss3.id);
    expect(ss3.students[0]!.suggestion).toEqual({
      outcome: 'GRADUATED',
      nextClassId: null,
      nextClassName: null,
    });
  });

  it('validates each outcome and saves all or nothing', async () => {
    const bad = await save([
      { enrollmentId: s.e.ada, outcome: 'PROMOTED' },
      { enrollmentId: s.e.ben, outcome: 'GRADUATED', nextClassId: s.jss2.id },
    ]).expect(400);
    expect(pluck(bad.body.error.details, 'path')).toEqual([
      ['decisions', 0, 'nextClassId'],
      ['decisions', 1, 'nextClassId'],
    ]);

    const wrong = await save([
      { enrollmentId: s.e.ada, outcome: 'PROMOTED', nextClassId: s.jss2.id },
      { enrollmentId: s.e.adaLastYear, outcome: 'PROMOTED', nextClassId: s.jss2.id },
      { enrollmentId: s.e.ben, outcome: 'PROMOTED', nextClassId: s.closed.id },
      { enrollmentId: s.e.chi, outcome: 'PROMOTED', nextClassId: randomUUID() },
    ]).expect(400);
    expect(wrong.body.error.details).toEqual([
      { path: ['decisions', 1, 'enrollmentId'], message: expect.stringMatching(/not enrolled/) },
      { path: ['decisions', 2, 'nextClassId'], message: 'JSS9 is deactivated.' },
      { path: ['decisions', 3, 'nextClassId'], message: 'Unknown class.' },
    ]);
    expect(await prisma.promotionDecision.count()).toBe(0);

    const ok = await save([
      { enrollmentId: s.e.ada, outcome: 'PROMOTED', nextClassId: s.jss2.id },
      { enrollmentId: s.e.ben, outcome: 'REPEATED' },
      { enrollmentId: s.e.dayo, outcome: 'GRADUATED' },
    ]).expect(200);
    expect(ok.body).toEqual({ saved: 3, unchanged: 0 });

    const jss1 = await getClass(s.jss1.id);
    expect(byName(jss1.students, 'Bello').decision).toMatchObject({
      outcome: 'REPEATED',
      nextClassId: s.jss1.id,
      appliedAt: null,
    });
    expect(jss1.decided).toBe(2);

    // Saving the same again changes nothing and writes no audit row.
    const again = await save([
      { enrollmentId: s.e.ada, outcome: 'PROMOTED', nextClassId: s.jss2.id },
    ]);
    expect(again.body).toEqual({ saved: 0, unchanged: 1 });
    const audit = await prisma.auditLog.findMany({ where: { action: 'promotion.recorded' } });
    expect(audit).toHaveLength(3);
    expect(
      audit.find((a) => (a.meta as { enrollmentId: string }).enrollmentId === s.e.ben)?.after,
    ).toEqual({ outcome: 'REPEATED', nextClassId: s.jss1.id });
  });

  it('marks a whole class as promoted, then the Admin changes one student', async () => {
    const marked = await api(app, cookie)
      .post(`${base()}/mark-all`)
      .send({ classId: s.jss1.id, outcome: 'PROMOTED', nextClassId: s.jss2.id })
      .expect(200);
    expect(marked.body).toMatchObject({ total: 3, decided: 3 });
    const markedRows = marked.body.students as PromotionRow[];
    expect(new Set(markedRows.map((r) => r.decision?.outcome))).toEqual(new Set(['PROMOTED']));

    await save([{ enrollmentId: s.e.chi, outcome: 'REPEATED' }]).expect(200);
    const jss1 = await getClass(s.jss1.id);
    expect(jss1.students.map((r) => r.decision?.outcome)).toEqual([
      'PROMOTED',
      'PROMOTED',
      'REPEATED',
    ]);

    const summary = await api(app, cookie).get(`${base()}/summary`).expect(200);
    expect(summary.body.classes).toEqual([
      expect.objectContaining({ className: 'JSS1', total: 3, decided: 3, applied: 0 }),
      expect.objectContaining({ className: 'SS3', total: 1, decided: 0, applied: 0 }),
    ]);

    await api(app, cookie)
      .post(`${base()}/mark-all`)
      .send({ classId: s.jss1.id, outcome: 'REPEATED', nextClassId: s.jss2.id })
      .expect(400);
    await api(app, cookie)
      .post(`${base()}/mark-all`)
      .send({ classId: s.jss1.id, outcome: 'PROMOTED', nextClassId: s.closed.id })
      .expect(400);
  });

  it('refuses to change a decision once applied; mark-all leaves it alone', async () => {
    await save([{ enrollmentId: s.e.ada, outcome: 'REPEATED' }]).expect(200);
    await prisma.promotionDecision.updateMany({ data: { appliedAt: new Date() } });

    const refused = await save([
      { enrollmentId: s.e.ada, outcome: 'PROMOTED', nextClassId: s.jss2.id },
    ]).expect(409);
    expect(refused.body.error.code).toBe('PROMOTION_APPLIED');

    await api(app, cookie)
      .post(`${base()}/mark-all`)
      .send({ classId: s.jss1.id, outcome: 'PROMOTED', nextClassId: s.jss2.id })
      .expect(200);
    const ada = byName((await getClass(s.jss1.id)).students, 'Adewale');
    expect(ada.decision).toMatchObject({ outcome: 'REPEATED', appliedAt: expect.any(String) });
  });

  it('only lets a withdrawn student be recorded as Withdrawn', async () => {
    // Not listed without a decision.
    expect(pluck((await getClass(s.jss1.id)).students, 'lastName')).not.toContain('Eze');
    const refused = await save([
      { enrollmentId: s.e.left, outcome: 'PROMOTED', nextClassId: s.jss2.id },
    ]).expect(400);
    expect(refused.body.error.details[0].message).toMatch(/no longer active/);
    await save([{ enrollmentId: s.e.left, outcome: 'WITHDRAWN' }]).expect(200);
    expect(pluck((await getClass(s.jss1.id)).students, 'lastName')).toContain('Eze');
  });

  it('answers 404 for an unknown session or class and 400 without a class', async () => {
    await api(app, cookie)
      .get(`/sessions/${randomUUID()}/promotion?classId=${s.jss1.id}`)
      .expect(404);
    await api(app, cookie).get(`${base()}?classId=${randomUUID()}`).expect(404);
    await api(app, cookie).get(base()).expect(400);
    await api(app, cookie)
      .put(`/sessions/${randomUUID()}/promotion`)
      .send({ decisions: [{ enrollmentId: s.e.ada, outcome: 'GRADUATED' }] })
      .expect(404);
  });

  it('is for Admins only', async () => {
    const teacher = await createTeacherUser(prisma);
    const student = await createStudentUser(prisma);
    for (const user of [teacher, student]) {
      const c = await login(app, user.loginId, user.password);
      await api(app, c).get(`${base()}?classId=${s.jss1.id}`).expect(403);
      await api(app, c).get(`${base()}/summary`).expect(403);
      await api(app, c)
        .put(base())
        .send({ decisions: [{ enrollmentId: s.e.ada, outcome: 'GRADUATED' }] })
        .expect(403);
      await api(app, c)
        .post(`${base()}/mark-all`)
        .send({ classId: s.jss1.id, outcome: 'PROMOTED', nextClassId: s.jss2.id })
        .expect(403);
    }
    const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
    const c = await login(app, superAdmin.loginId, superAdmin.password);
    await api(app, c).get(`${base()}?classId=${s.jss1.id}`).expect(200);
  });
});
