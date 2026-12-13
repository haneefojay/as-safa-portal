import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  FULL_CONDUCT,
  addClassSubjects,
  createClass,
  createSession,
  createSignedClassTeacher,
  createStudentUser,
  createSubject,
  createUser,
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('student results (BE-4.6)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let adminCookie: string;
  let me: TestUser & { studentId: string };
  let meCookie: string;
  let ctx: {
    termId: string;
    oldTermId: string;
    classId: string;
    oldClassId: string;
    mine: string;
    classmate: string;
    oldMine: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const old = await createSession(prisma, { startYear: 2025 });
    const session = await createSession(prisma, { current: true });
    const jss1 = await createClass(prisma, { name: 'JSS1 A', level: 'JSS', sortOrder: 10 });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    const math = await createSubject(prisma, 'Mathematics');
    await addClassSubjects(prisma, jss1.id, old.id, [math.id]);
    await addClassSubjects(prisma, jss2.id, session.id, [math.id]);
    await createSignedClassTeacher(prisma, { classId: jss1.id, sessionId: old.id });
    await createSignedClassTeacher(prisma, { classId: jss2.id, sessionId: session.id });
    me = await createStudentUser(prisma, { lastName: 'Adewale' });
    const classmate = await createStudentUser(prisma, { lastName: 'Bello' });
    const oldMine = await enroll(prisma, {
      studentId: me.studentId,
      sessionId: old.id,
      classId: jss1.id,
    });
    const mine = await enroll(prisma, {
      studentId: me.studentId,
      sessionId: session.id,
      classId: jss2.id,
    });
    const classmateEnrollment = await enroll(prisma, {
      studentId: classmate.studentId,
      sessionId: session.id,
      classId: jss2.id,
    });
    admin = await createUser(prisma, { role: 'ADMIN' });
    for (const [enrollmentId, termId] of [
      [oldMine, old.termIds[0]],
      [mine, session.termIds[0]],
      [classmateEnrollment, session.termIds[0]],
    ] as const) {
      await prisma.result.create({
        data: {
          enrollmentId,
          subjectId: math.id,
          termId,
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
          termId,
          classTeacherComment: 'Good.',
          classTeacherCommentAt: new Date(),
          ...FULL_CONDUCT,
        },
      });
    }
    adminCookie = await login(app, admin.loginId, admin.password);
    meCookie = await login(app, me.loginId, me.password);
    ctx = {
      termId: session.termIds[0],
      oldTermId: old.termIds[0],
      classId: jss2.id,
      oldClassId: jss1.id,
      mine,
      classmate: classmateEnrollment,
      oldMine,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const publish = (classId: string, termId: string) =>
    api(app, adminCookie)
      .post(`/classes/${classId}/terms/${termId}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);

  it('shows nothing until published, then only published terms, newest first', async () => {
    let list = await api(app, meCookie).get('/me/results').expect(200);
    expect(list.body.items).toEqual([]);
    await api(app, meCookie).get(`/me/results/${ctx.termId}`).expect(404);

    await publish(ctx.oldClassId, ctx.oldTermId);
    await publish(ctx.classId, ctx.termId);
    list = await api(app, meCookie).get('/me/results').expect(200);
    expect(list.body.items).toEqual([
      expect.objectContaining({
        termId: ctx.termId,
        termName: 'First Term',
        sessionName: '2026/2027',
        className: 'JSS2 A',
      }),
      expect.objectContaining({
        termId: ctx.oldTermId,
        sessionName: '2025/2026',
        className: 'JSS1 A',
      }),
    ]);

    const card = await api(app, meCookie).get(`/me/results/${ctx.termId}`).expect(200);
    expect(card.body).toMatchObject({
      status: 'PUBLISHED',
      student: { enrollmentId: ctx.mine, surname: 'Adewale' },
      summary: { position: 1, outOf: 2 },
      publication: { version: 1 },
    });
  });

  it('hides results again after unpublish', async () => {
    await publish(ctx.classId, ctx.termId);
    await api(app, adminCookie)
      .post(`/classes/${ctx.classId}/terms/${ctx.termId}/unpublish`)
      .send({ reason: 'Score typo to correct.' })
      .expect(200);
    const list = await api(app, meCookie).get('/me/results').expect(200);
    expect(list.body.items).toEqual([]);
    await api(app, meCookie).get(`/me/results/${ctx.termId}`).expect(404);
    await api(app, meCookie).get(`/report-cards/${ctx.mine}/${ctx.termId}`).expect(404);
  });

  it("never serves another student's card, by any route", async () => {
    await publish(ctx.classId, ctx.termId);
    await api(app, meCookie).get(`/report-cards/${ctx.classmate}/${ctx.termId}`).expect(404);
    // /me/results/:termId resolves the enrollment from the session, never from the client.
    const card = await api(app, meCookie).get(`/me/results/${ctx.termId}`).expect(200);
    expect(card.body.student.enrollmentId).toBe(ctx.mine);
    // A term of a session the student was not enrolled in, an unknown term, a bad id.
    const later = await createSession(prisma, { startYear: 2027 });
    await api(app, meCookie).get(`/me/results/${later.termIds[0]}`).expect(404);
    await api(app, meCookie).get(`/me/results/${randomUUID()}`).expect(404);
    await api(app, meCookie).get('/me/results/not-a-uuid').expect(400);
  });

  it('lets a graduated student keep access to published results (Q17)', async () => {
    await publish(ctx.classId, ctx.termId);
    await prisma.student.update({ where: { id: me.studentId }, data: { status: 'GRADUATED' } });
    const list = await api(app, meCookie).get('/me/results').expect(200);
    expect(pluck(list.body.items, 'termId')).toEqual([ctx.termId]);
    await api(app, meCookie).get(`/me/results/${ctx.termId}`).expect(200);
  });

  it('is for students only', async () => {
    await api(app, adminCookie).get('/me/results').expect(403);
    await api(app, adminCookie).get(`/me/results/${ctx.termId}`).expect(403);
  });
});
