import { randomUUID } from 'node:crypto';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { createTestApp } from './utils/create-test-app';
import {
  FULL_CONDUCT,
  addClassSubjects,
  createClass,
  createClassTeacher,
  createSession,
  createStudentUser,
  createSubject,
  createTeacherUser,
  createTeachingAssignment,
  createUser,
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('publish and unpublish (BE-4.5)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let adminCookie: string;
  let teacherCookie: string;
  let classTeacherCookie: string;
  let student: TestUser;
  let ctx: {
    termId: string;
    closedTermId: string;
    classId: string;
    otherClassId: string;
    math: string;
    /** Surname order: Adewale, Bello. */
    enrollments: string[];
    otherEnrollment: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    const jss3 = await createClass(prisma, { name: 'JSS3 A', level: 'JSS', sortOrder: 30 });
    const math = await createSubject(prisma, 'Mathematics');
    await addClassSubjects(prisma, jss2.id, session.id, [math.id]);
    await addClassSubjects(prisma, jss3.id, session.id, [math.id]);
    const enrollments: string[] = [];
    for (const lastName of ['Adewale', 'Bello']) {
      const s = await createStudentUser(prisma, { lastName });
      if (lastName === 'Adewale') student = s;
      enrollments.push(
        await enroll(prisma, { studentId: s.studentId, sessionId: session.id, classId: jss2.id }),
      );
    }
    const other = await createStudentUser(prisma, { lastName: 'Coker' });
    const otherEnrollment = await enroll(prisma, {
      studentId: other.studentId,
      sessionId: session.id,
      classId: jss3.id,
    });

    const teacher = await createTeacherUser(prisma);
    const classTeacher = await createTeacherUser(prisma);
    for (const classId of [jss2.id, jss3.id]) {
      await createTeachingAssignment(prisma, {
        teacherId: teacher.teacherId,
        classId,
        subjectId: math.id,
        sessionId: session.id,
      });
    }
    await createClassTeacher(prisma, {
      teacherId: classTeacher.teacherId,
      classId: jss2.id,
      sessionId: session.id,
    });
    admin = await createUser(prisma, { role: 'ADMIN' });
    adminCookie = await login(app, admin.loginId, admin.password);
    teacherCookie = await login(app, teacher.loginId, teacher.password);
    classTeacherCookie = await login(app, classTeacher.loginId, classTeacher.password);
    ctx = {
      termId: session.termIds[0],
      closedTermId: session.termIds[1],
      classId: jss2.id,
      otherClassId: jss3.id,
      math: math.id,
      enrollments,
      otherEnrollment,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const base = (classId = ctx.classId, termId = ctx.termId) =>
    `/classes/${classId}/terms/${termId}`;
  const publish = (body: object = { notifyParents: false }, key = randomUUID()) =>
    api(app, adminCookie).post(`${base()}/publish`).set('Idempotency-Key', key).send(body);

  const result = (enrollmentId: string, exam: number | null, termId = ctx.termId) =>
    prisma.result.create({
      data: {
        enrollmentId,
        subjectId: ctx.math,
        termId,
        test1: 15,
        test2: 15,
        exam,
        enteredById: admin.id,
        updatedById: admin.id,
      },
    });
  const comment = (enrollmentId: string) =>
    prisma.termComment.create({
      data: {
        enrollmentId,
        termId: ctx.termId,
        classTeacherComment: 'Good work.',
        classTeacherCommentAt: new Date(),
        ...FULL_CONDUCT,
      },
    });
  /** JSS2 A complete: Adewale 75, Bello 70, both commented. */
  const completeClass = async () => {
    await result(ctx.enrollments[0]!, 45);
    await result(ctx.enrollments[1]!, 40);
    await comment(ctx.enrollments[0]!);
    await comment(ctx.enrollments[1]!);
  };
  const saveScore = async (exam: number, status: number, termId = ctx.termId) => {
    const sheet = await api(app, teacherCookie)
      .get(`/score-sheets?classId=${ctx.classId}&subjectId=${ctx.math}&termId=${termId}`)
      .expect(200);
    const row = (sheet.body.rows as Array<{ enrollmentId: string; updatedAt: string | null }>)[0]!;
    return api(app, teacherCookie)
      .put('/score-sheets')
      .send({
        classId: ctx.classId,
        subjectId: ctx.math,
        termId,
        rows: [
          {
            enrollmentId: row.enrollmentId,
            test1: 15,
            test2: 15,
            exam,
            test1Absent: false,
            test2Absent: false,
            examAbsent: false,
            updatedAt: row.updatedAt,
          },
        ],
      })
      .expect(status);
  };

  it('publishes a complete class: version 1, one snapshot per student, audited', async () => {
    await completeClass();
    const res = await publish({ notifyParents: true }).expect(200);
    expect(res.body).toMatchObject({
      className: 'JSS2 A',
      status: 'PUBLISHED',
      version: 1,
      publishedBy: { name: expect.any(String) as string },
      forced: false,
      snapshots: 2,
      // BE-6.3: one text per student, queued (no worker runs in this file).
      sms: { pending: 2, sent: 0, delivered: 0, failed: 0, undeliverable: 0, skipped: 0 },
    });
    const snapshots = await prisma.reportCardSnapshot.findMany();
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]!.payload).toMatchObject({
      status: 'PUBLISHED',
      publication: { version: 1 },
    });

    const audit = await prisma.auditLog.findMany({ where: { action: 'results.published' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entityType: 'ResultPublication',
      after: { status: 'PUBLISHED', version: 1 },
      meta: {
        students: 2,
        forced: false,
        notifyParents: true,
        classId: ctx.classId,
        firstTime: 2,
        updated: 0,
        positionOnly: 0,
      },
    });

    const overview = await api(app, adminCookie)
      .get(`/terms/${ctx.termId}/results-overview`)
      .expect(200);
    expect(overview.body.items[0]).toMatchObject({ status: 'PUBLISHED', readyToPublish: false });

    // The report card is now the snapshot, for the Admin and for the student.
    const card = await api(app, adminCookie)
      .get(`/report-cards/${ctx.enrollments[0]}/${ctx.termId}`)
      .expect(200);
    expect(card.body).toMatchObject({ status: 'PUBLISHED', publication: { version: 1 } });
    const studentCookie = await login(app, student.loginId, student.password);
    await api(app, studentCookie)
      .get(`/report-cards/${ctx.enrollments[0]}/${ctx.termId}`)
      .expect(200);
    await api(app, studentCookie)
      .get(`/report-cards/${ctx.enrollments[1]}/${ctx.termId}`)
      .expect(404);
  });

  it('refuses an incomplete class with the missing items, unless forced with a reason', async () => {
    await result(ctx.enrollments[0]!, 45);
    await result(ctx.enrollments[1]!, null);
    await comment(ctx.enrollments[0]!);
    const res = await publish().expect(409);
    expect(res.body.error.code).toBe('RESULTS_INCOMPLETE');
    expect(res.body.error.details).toEqual([
      {
        path: ['students', ctx.enrollments[1]],
        message: expect.stringMatching(
          /^Bello .*: Mathematics not complete; no class teacher comment; conduct and attendance not complete\.$/,
        ) as string,
      },
    ]);
    expect(await prisma.reportCardSnapshot.count()).toBe(0);

    const noReason = await publish({ force: true, notifyParents: false }).expect(400);
    expect(noReason.body.error.details[0].path).toEqual(['forceReason']);

    const forced = await publish({
      force: true,
      forceReason: 'Bello was ill during the exam.',
      notifyParents: false,
    }).expect(200);
    expect(forced.body).toMatchObject({
      forced: true,
      forceReason: 'Bello was ill during the exam.',
      snapshots: 2,
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'results.published' },
    });
    expect(audit.meta).toMatchObject({
      forced: true,
      forceReason: 'Bello was ill during the exam.',
      incompleteStudents: 1,
    });
  });

  it('cannot publish a class with no students, even forced', async () => {
    const empty = await createClass(prisma, { name: 'SS3 A', level: 'SSS', sortOrder: 60 });
    const res = await api(app, adminCookie)
      .post(`${base(empty.id)}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ force: true, forceReason: 'Testing an empty class.', notifyParents: false })
      .expect(409);
    expect(res.body.error.code).toBe('RESULTS_INCOMPLETE');
  });

  it('replays an idempotent retry, needs the key, and refuses a second publish', async () => {
    await completeClass();
    await api(app, adminCookie)
      .post(`${base()}/publish`)
      .send({ notifyParents: false })
      .expect(400);
    const key = randomUUID();
    const first = await publish({ notifyParents: false }, key).expect(200);
    const replay = await publish({ notifyParents: false }, key).expect(200);
    expect(replay.body).toEqual(first.body);
    expect(await prisma.auditLog.count({ where: { action: 'results.published' } })).toBe(1);

    const again = await publish().expect(409);
    expect(again.body.error.code).toBe('ALREADY_PUBLISHED');
  });

  it('teachers cannot publish', async () => {
    await completeClass();
    await api(app, teacherCookie)
      .post(`${base()}/publish`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(403);
  });

  it('locks scores and comments while published; unpublish reopens them; republish is version 2', async () => {
    await completeClass();
    await publish().expect(200);

    const locked = await saveScore(50, 423);
    expect(locked.body.error).toMatchObject({
      code: 'RESULTS_LOCKED',
      details: [{ path: ['lockedReason'], message: 'PUBLISHED' }],
    });
    const sheet = await api(app, teacherCookie)
      .get(`/score-sheets?classId=${ctx.classId}&subjectId=${ctx.math}&termId=${ctx.termId}`)
      .expect(200);
    expect(sheet.body).toMatchObject({ locked: true, lockedReason: 'PUBLISHED', canEdit: false });
    await api(app, classTeacherCookie)
      .put(`${base()}/comments`)
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'Changed.' }] })
      .expect(423);
    await api(app, adminCookie)
      .put(`${base()}/principal-comments`)
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], principalComment: 'Changed.' }] })
      .expect(423);

    const short = await api(app, adminCookie)
      .post(`${base()}/unpublish`)
      .send({ reason: 'typo' })
      .expect(400);
    expect(short.body.error.details[0].path).toEqual(['reason']);
    const unpublished = await api(app, adminCookie)
      .post(`${base()}/unpublish`)
      .send({ reason: 'Wrong exam score for Adewale.' })
      .expect(200);
    expect(unpublished.body).toMatchObject({
      status: 'UNPUBLISHED',
      version: 1,
      unpublishReason: 'Wrong exam score for Adewale.',
      unpublishedBy: { name: expect.any(String) as string },
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'results.unpublished' },
    });
    expect(audit.meta).toMatchObject({ reason: 'Wrong exam score for Adewale.' });

    // The student no longer sees the card; snapshots are kept for history.
    const studentCookie = await login(app, student.loginId, student.password);
    await api(app, studentCookie)
      .get(`/report-cards/${ctx.enrollments[0]}/${ctx.termId}`)
      .expect(404);
    expect(await prisma.reportCardSnapshot.count()).toBe(2);

    // Teacher corrects the score; republish creates version 2 snapshots.
    await saveScore(55, 200);
    const again = await publish().expect(200);
    expect(again.body).toMatchObject({ status: 'PUBLISHED', version: 2, snapshots: 2 });
    const card = await api(app, studentCookie)
      .get(`/report-cards/${ctx.enrollments[0]}/${ctx.termId}`)
      .expect(200);
    expect(card.body.publication.version).toBe(2);
    expect(card.body.subjects[0]).toMatchObject({ exam: 55, total: 85 });
  });

  it('is 409 NOT_PUBLISHED when unpublishing results that are not published, and 404 for unknown ids', async () => {
    const res = await api(app, adminCookie)
      .post(`${base()}/unpublish`)
      .send({ reason: 'Nothing to unpublish here.' })
      .expect(409);
    expect(res.body.error.code).toBe('NOT_PUBLISHED');
    const unknown = randomUUID();
    await api(app, adminCookie)
      .get(`${base(unknown)}/publication`)
      .expect(404);
    await api(app, adminCookie)
      .get(`${base(ctx.classId, unknown)}/publication`)
      .expect(404);
    const fresh = await api(app, adminCookie).get(`${base()}/publication`).expect(200);
    expect(fresh.body).toMatchObject({ status: 'UNPUBLISHED', version: 0, snapshots: 0 });
  });

  it('opens a closed term for corrections with an edit window (max 7 days, unpublished only)', async () => {
    await result(ctx.enrollments[0]!, 40, ctx.closedTermId);
    const closed = await saveScore(45, 423, ctx.closedTermId);
    expect(closed.body.error.details[0].message).toBe('TERM_NOT_ACTIVE');

    const tooLong = await api(app, adminCookie)
      .post(`${base(ctx.classId, ctx.closedTermId)}/edit-window`)
      .send({ until: new Date(Date.now() + 8 * 24 * 3600 * 1000).toISOString() })
      .expect(400);
    expect(tooLong.body.error.details[0].path).toEqual(['until']);
    await api(app, adminCookie)
      .post(`${base(ctx.classId, ctx.closedTermId)}/edit-window`)
      .send({ until: new Date(Date.now() - 1000).toISOString() })
      .expect(400);
    const active = await api(app, adminCookie)
      .post(`${base()}/edit-window`)
      .send({ until: new Date(Date.now() + 3600 * 1000).toISOString() })
      .expect(409);
    expect(active.body.error.code).toBe('CONFLICT');

    const until = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const res = await api(app, adminCookie)
      .post(`${base(ctx.classId, ctx.closedTermId)}/edit-window`)
      .send({ until })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'UNPUBLISHED', version: 0, editableUntil: until });
    await saveScore(45, 200, ctx.closedTermId);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'results.editWindow.granted' },
    });
    expect(audit).toMatchObject({
      entityType: 'ResultPublication',
      before: { editableUntil: null },
      after: { editableUntil: until },
    });
  });

  it('lists open edit windows to the teachers who can use them on GET /me/assignments (Q28)', async () => {
    const none = await api(app, teacherCookie).get('/me/assignments').expect(200);
    expect(none.body.editWindows).toEqual([]);

    const until = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await api(app, adminCookie)
      .post(`${base(ctx.classId, ctx.closedTermId)}/edit-window`)
      .send({ until })
      .expect(200);
    // An expired window in the other class is not listed.
    await prisma.resultPublication.create({
      data: {
        classId: ctx.otherClassId,
        termId: ctx.closedTermId,
        editableUntil: new Date(Date.now() - 60 * 1000),
      },
    });

    const term = { id: ctx.closedTermId, name: 'Second Term', sessionName: expect.any(String) };
    const subjectTeacher = await api(app, teacherCookie).get('/me/assignments').expect(200);
    expect(subjectTeacher.body.editWindows).toEqual([
      {
        classId: ctx.classId,
        className: 'JSS2 A',
        term,
        editableUntil: until,
        subjects: [{ subjectId: ctx.math, subjectName: 'Mathematics' }],
        isClassTeacher: false,
      },
    ]);
    const formTeacher = await api(app, classTeacherCookie).get('/me/assignments').expect(200);
    expect(formTeacher.body.editWindows).toEqual([
      expect.objectContaining({ classId: ctx.classId, subjects: [], isClassTeacher: true }),
    ]);

    // A teacher with no assignment in the class sees nothing.
    const stranger = await createTeacherUser(prisma);
    const strangerCookie = await login(app, stranger.loginId, stranger.password);
    const strangers = await api(app, strangerCookie).get('/me/assignments').expect(200);
    expect(strangers.body.editWindows).toEqual([]);

    // Once published, the window no longer lets anyone edit, so it is not listed.
    await prisma.resultPublication.update({
      where: { classId_termId: { classId: ctx.classId, termId: ctx.closedTermId } },
      data: { status: 'PUBLISHED', version: 1, publishedAt: new Date(), publishedById: admin.id },
    });
    const published = await api(app, teacherCookie).get('/me/assignments').expect(200);
    expect(published.body.editWindows).toEqual([]);
  });

  it('leaves withdrawn students out of the teacher student counts, but keeps their records', async () => {
    const { studentId } = await prisma.enrollment.findUniqueOrThrow({
      where: { id: ctx.enrollments[1]! },
    });
    await prisma.student.update({ where: { id: studentId }, data: { status: 'WITHDRAWN' } });

    const mine = await api(app, teacherCookie).get('/me/assignments').expect(200);
    const jss2 = (
      mine.body.items as { classId: string; studentCount: number; completion: unknown }[]
    ).find((i) => i.classId === ctx.classId);
    expect(jss2).toMatchObject({ studentCount: 1, completion: { entered: 0, total: 1 } });
    const led = await api(app, classTeacherCookie).get('/me/class-teacher').expect(200);
    expect(led.body.items).toEqual([
      expect.objectContaining({ classId: ctx.classId, studentCount: 1 }),
    ]);

    // The student and the enrollment are still there for Admins.
    await api(app, adminCookie).get(`/students/${studentId}`).expect(200);
    expect(await prisma.enrollment.count({ where: { classId: ctx.classId } })).toBe(2);
  });

  it('refuses an edit window while published', async () => {
    await prisma.resultPublication.create({
      data: {
        classId: ctx.classId,
        termId: ctx.closedTermId,
        status: 'PUBLISHED',
        version: 1,
        publishedById: admin.id,
        publishedAt: new Date(),
      },
    });
    const res = await api(app, adminCookie)
      .post(`${base(ctx.classId, ctx.closedTermId)}/edit-window`)
      .send({ until: new Date(Date.now() + 3600 * 1000).toISOString() })
      .expect(409);
    expect(res.body.error.code).toBe('ALREADY_PUBLISHED');
  });

  it('publishes every ready class of the term, one result per class', async () => {
    await completeClass();
    await api(app, adminCookie)
      .post(`/terms/${ctx.termId}/publish-ready`)
      .send({ notifyParents: false })
      .expect(400);
    const key = randomUUID();
    const res = await api(app, adminCookie)
      .post(`/terms/${ctx.termId}/publish-ready`)
      .set('Idempotency-Key', key)
      .send({ notifyParents: false })
      .expect(200);
    // JSS3 A is not ready (nothing entered), so only JSS2 A is attempted.
    expect(res.body.items).toEqual([
      {
        classId: ctx.classId,
        className: 'JSS2 A',
        outcome: 'PUBLISHED',
        version: 1,
        error: null,
      },
    ]);
    const replay = await api(app, adminCookie)
      .post(`/terms/${ctx.termId}/publish-ready`)
      .set('Idempotency-Key', key)
      .send({ notifyParents: false })
      .expect(200);
    expect(replay.body).toEqual(res.body);
    const second = await api(app, adminCookie)
      .post(`/terms/${ctx.termId}/publish-ready`)
      .set('Idempotency-Key', randomUUID())
      .send({ notifyParents: false })
      .expect(200);
    expect(pluck(second.body.items, 'className')).toEqual([]);
  });
});
