import { type NestExpressApplication } from '@nestjs/platform-express';
import { SETTING_DEFAULTS } from '@asafa/shared';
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
  enroll,
  type TestUser,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('comments (BE-4.3)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let classTeacher: TestUser & { teacherId: string };
  let ctCookie: string;
  let subjectCookie: string;
  let adminCookie: string;
  let admin: TestUser;
  let ctx: {
    classId: string;
    otherClassId: string;
    termIds: string[];
    enrollments: string[];
    outsider: string;
    math: string;
  };

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const session = await createSession(prisma, { current: true });
    const jss2 = await createClass(prisma, { name: 'JSS2 A', level: 'JSS', sortOrder: 20 });
    const other = await createClass(prisma, { name: 'JSS3', level: 'JSS', sortOrder: 30 });
    const english = await createSubject(prisma, 'English');
    const math = await createSubject(prisma, 'Mathematics');
    await addClassSubjects(prisma, jss2.id, session.id, [english.id, math.id]);
    const enrollments = [];
    for (const lastName of ['Bello', 'Adewale']) {
      const s = await createStudentUser(prisma, { lastName });
      enrollments.push(
        await enroll(prisma, { studentId: s.studentId, sessionId: session.id, classId: jss2.id }),
      );
    }
    const outsiderStudent = await createStudentUser(prisma);
    const outsider = await enroll(prisma, {
      studentId: outsiderStudent.studentId,
      sessionId: session.id,
      classId: other.id,
    });

    classTeacher = await createTeacherUser(prisma);
    await createClassTeacher(prisma, {
      teacherId: classTeacher.teacherId,
      classId: jss2.id,
      sessionId: session.id,
    });
    const subjectTeacher = await createTeacherUser(prisma);
    await createTeachingAssignment(prisma, {
      teacherId: subjectTeacher.teacherId,
      classId: jss2.id,
      subjectId: math.id,
      sessionId: session.id,
    });
    admin = await createUser(prisma, { role: 'ADMIN' });
    ctCookie = await login(app, classTeacher.loginId, classTeacher.password);
    subjectCookie = await login(app, subjectTeacher.loginId, subjectTeacher.password);
    adminCookie = await login(app, admin.loginId, admin.password);
    ctx = {
      classId: jss2.id,
      otherClassId: other.id,
      termIds: session.termIds,
      // Surname order: Adewale, Bello.
      enrollments: [enrollments[1]!, enrollments[0]!],
      outsider,
      math: math.id,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const path = (termId = ctx.termIds[0], classId = ctx.classId) =>
    `/classes/${classId}/terms/${termId}/comments`;
  const principalPath = (termId = ctx.termIds[0]) =>
    `/classes/${ctx.classId}/terms/${termId}/principal-comments`;

  it('lists students with comments, average and completeness for the class teacher', async () => {
    // One complete subject for Adewale: average 75 over complete subjects, 1 of 2 complete.
    await prisma.result.create({
      data: {
        enrollmentId: ctx.enrollments[0]!,
        subjectId: ctx.math,
        termId: ctx.termIds[0]!,
        test1: 15,
        test2: 15,
        exam: 45,
        enteredById: admin.id,
        updatedById: admin.id,
      },
    });
    const res = await api(app, ctCookie).get(path()).expect(200);
    expect(res.body).toMatchObject({
      className: 'JSS2 A',
      locked: false,
      canEdit: true,
      canEditPrincipal: false,
      showPrincipalComment: false,
      completion: { comments: 0, total: 2 },
    });
    expect(pluck(res.body.rows, 'enrollmentId')).toEqual(ctx.enrollments);
    expect(res.body.rows[0]).toMatchObject({
      classTeacherComment: null,
      classTeacherCommentAt: null,
      average: 75,
      subjects: { complete: 1, total: 2 },
    });
  });

  it('saves trimmed comments, clears empty ones, audits changes only, and detects stale edits', async () => {
    const res = await api(app, ctCookie)
      .put(path())
      .send({
        rows: [
          { enrollmentId: ctx.enrollments[0], classTeacherComment: '  A hard-working student.  ' },
          { enrollmentId: ctx.enrollments[1], classTeacherComment: '' },
        ],
      })
      .expect(200);
    expect(res.body.changed).toBe(1);
    expect(res.body.rows[0]).toMatchObject({ classTeacherComment: 'A hard-working student.' });
    expect(res.body.rows[1]).toMatchObject({ classTeacherComment: null });
    const at = res.body.rows[0].classTeacherCommentAt as string;

    const stored = await prisma.termComment.findFirstOrThrow();
    expect(stored.classTeacherId).toBe(classTeacher.teacherId);

    await api(app, ctCookie)
      .put(path())
      .send({
        rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'Better.', updatedAt: at }],
      })
      .expect(200);
    const stale = await api(app, ctCookie)
      .put(path())
      .send({
        rows: [
          { enrollmentId: ctx.enrollments[0], classTeacherComment: 'Old tab.', updatedAt: at },
        ],
      })
      .expect(409);
    expect(stale.body.error).toMatchObject({ code: 'STALE_ROW', details: [{ path: ['rows', 0] }] });

    const audit = await prisma.auditLog.findMany({
      where: { action: 'comment.changed' },
      orderBy: { at: 'asc' },
    });
    expect(audit).toHaveLength(2);
    expect(audit[1]).toMatchObject({
      entityType: 'TermComment',
      before: { comment: 'A hard-working student.' },
      after: { comment: 'Better.' },
      meta: { kind: 'classTeacher', enrollmentId: ctx.enrollments[0] },
    });
  });

  it('limits comments to 500 characters after trimming', async () => {
    const res = await api(app, ctCookie)
      .put(path())
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'x'.repeat(501) }] })
      .expect(400);
    expect(res.body.error.details[0].path).toEqual(['rows', 0, 'classTeacherComment']);
    await api(app, ctCookie)
      .put(path())
      .send({
        rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: ` ${'x'.repeat(500)} ` }],
      })
      .expect(200);
  });

  it('is 404 for a subject teacher of the class (GET and PUT) and for another class', async () => {
    await api(app, subjectCookie).get(path()).expect(404);
    await api(app, subjectCookie)
      .put(path())
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'x' }] })
      .expect(404);
    await api(app, ctCookie).get(path(ctx.termIds[0], ctx.otherClassId)).expect(404);
    expect(await prisma.termComment.count()).toBe(0);
  });

  it('rejects a student from another class with the row path', async () => {
    const res = await api(app, ctCookie)
      .put(path())
      .send({ rows: [{ enrollmentId: ctx.outsider, classTeacherComment: 'x' }] })
      .expect(400);
    expect(res.body.error.details[0].path).toEqual(['rows', 0, 'enrollmentId']);
  });

  it('is 423 for a term that is not active', async () => {
    const res = await api(app, ctCookie)
      .put(path(ctx.termIds[1]))
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'x' }] })
      .expect(423);
    expect(res.body.error.code).toBe('RESULTS_LOCKED');
  });

  it('Admins read comments and write principal comments; teachers cannot', async () => {
    const list = await api(app, adminCookie).get(path()).expect(200);
    expect(list.body).toMatchObject({ canEdit: false, canEditPrincipal: true });

    const res = await api(app, adminCookie)
      .put(principalPath())
      .send({ rows: [{ enrollmentId: ctx.enrollments[1], principalComment: 'Good result.' }] })
      .expect(200);
    expect(res.body.rows[0]).toMatchObject({
      principalComment: 'Good result.',
      classTeacherComment: null,
    });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'comment.changed' } });
    expect(audit.meta).toMatchObject({ kind: 'principal' });

    await api(app, ctCookie)
      .put(principalPath())
      .send({ rows: [{ enrollmentId: ctx.enrollments[1], principalComment: 'x' }] })
      .expect(403);
    await api(app, adminCookie)
      .put(path())
      .send({ rows: [{ enrollmentId: ctx.enrollments[1], classTeacherComment: 'x' }] })
      .expect(403);
  });

  it('a principal comment does not make the class teacher comment stale', async () => {
    const first = await api(app, ctCookie)
      .put(path())
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], classTeacherComment: 'Neat work.' }] })
      .expect(200);
    await api(app, adminCookie)
      .put(principalPath())
      .send({ rows: [{ enrollmentId: ctx.enrollments[0], principalComment: 'Well done.' }] })
      .expect(200);
    await api(app, ctCookie)
      .put(path())
      .send({
        rows: [
          {
            enrollmentId: ctx.enrollments[0],
            classTeacherComment: 'Neat and careful work.',
            updatedAt: first.body.rows[0].classTeacherCommentAt as string,
          },
        ],
      })
      .expect(200);
  });

  it('serves the comment bank from settings', async () => {
    const res = await api(app, ctCookie).get('/comment-bank').expect(200);
    expect(res.body.items).toEqual(SETTING_DEFAULTS['comments.bank']);
    await api(app, adminCookie)
      .patch('/settings')
      .send({ 'comments.bank': ['Keep it up.'] })
      .expect(200);
    const after = await api(app, ctCookie).get('/comment-bank').expect(200);
    expect(after.body.items).toEqual(['Keep it up.']);
  });
});
