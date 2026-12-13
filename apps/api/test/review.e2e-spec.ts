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

type Scores = [number | 'ABS', number, number | null];

describe('admin review and report card view model (BE-4.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: TestUser;
  let adminCookie: string;
  let student: TestUser & { studentId: string };
  let ctx: {
    sessionId: string;
    termId: string;
    classId: string;
    emptyClassId: string;
    english: string;
    math: string;
    /** Surname order: Adewale, Bello, Coker. */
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
    const empty = await createClass(prisma, { name: 'JSS3 A', level: 'JSS', sortOrder: 30 });
    const english = await createSubject(prisma, 'English Language');
    const math = await createSubject(prisma, 'Mathematics');
    await addClassSubjects(prisma, jss2.id, session.id, [english.id, math.id]);
    await addClassSubjects(prisma, empty.id, session.id, [english.id]);

    const enrollments: string[] = [];
    for (const lastName of ['Adewale', 'Bello', 'Coker']) {
      const s = await createStudentUser(prisma, { lastName });
      if (lastName === 'Adewale') student = s;
      enrollments.push(
        await enroll(prisma, { studentId: s.studentId, sessionId: session.id, classId: jss2.id }),
      );
    }
    const other = await createStudentUser(prisma, { lastName: 'Dada' });
    const otherEnrollment = await enroll(prisma, {
      studentId: other.studentId,
      sessionId: session.id,
      classId: empty.id,
    });

    const mathTeacher = await createTeacherUser(prisma);
    await createTeachingAssignment(prisma, {
      teacherId: mathTeacher.teacherId,
      classId: jss2.id,
      subjectId: math.id,
      sessionId: session.id,
    });
    const classTeacher = await createTeacherUser(prisma);
    await createClassTeacher(prisma, {
      teacherId: classTeacher.teacherId,
      classId: jss2.id,
      sessionId: session.id,
    });

    admin = await createUser(prisma, { role: 'ADMIN' });
    adminCookie = await login(app, admin.loginId, admin.password);
    ctx = {
      sessionId: session.id,
      termId: session.termIds[0],
      classId: jss2.id,
      emptyClassId: empty.id,
      english: english.id,
      math: math.id,
      enrollments,
      otherEnrollment,
    };
  });

  afterAll(async () => {
    await app.close();
  });

  const score = async (enrollment: number, subjectId: string, [t1, t2, exam]: Scores) => {
    await prisma.result.create({
      data: {
        enrollmentId: ctx.enrollments[enrollment]!,
        subjectId,
        termId: ctx.termId,
        test1: t1 === 'ABS' ? null : t1,
        test1Absent: t1 === 'ABS',
        test2: t2,
        exam,
        enteredById: admin.id,
        updatedById: admin.id,
      },
    });
  };
  const comment = async (enrollment: number, text: string) => {
    await prisma.termComment.create({
      data: {
        enrollmentId: ctx.enrollments[enrollment]!,
        termId: ctx.termId,
        classTeacherComment: text,
        classTeacherCommentAt: new Date(),
        ...FULL_CONDUCT,
      },
    });
  };
  /** Adewale and Bello tie on 72.5; Coker misses the English exam. */
  const enterScores = async () => {
    await score(0, ctx.english, [18, 17, 50]); // 85
    await score(0, ctx.math, ['ABS', 15, 45]); // 60
    await score(1, ctx.english, [15, 15, 45]); // 75
    await score(1, ctx.math, [15, 15, 40]); // 70
    await score(2, ctx.english, [10, 10, null]); // incomplete
    await score(2, ctx.math, [10, 10, 30]); // 50
  };
  const reviewPath = () => `/classes/${ctx.classId}/terms/${ctx.termId}/review`;
  const cardPath = (enrollment = ctx.enrollments[0]!) =>
    `/report-cards/${enrollment}/${ctx.termId}`;

  it('shows every active class in the overview with progress and status', async () => {
    let res = await api(app, adminCookie).get(`/terms/${ctx.termId}/results-overview`).expect(200);
    expect(res.body.term).toMatchObject({ id: ctx.termId, name: 'First Term', isActive: true });
    expect(pluck(res.body.items, 'className')).toEqual(['JSS2 A', 'JSS3 A']);
    expect(res.body.items[0]).toMatchObject({
      students: 3,
      subjects: 2,
      scores: { complete: 0, total: 6, percent: 0 },
      comments: { complete: 0, total: 3, percent: 0 },
      status: 'NOT_STARTED',
      readyToPublish: false,
    });

    await enterScores();
    await comment(0, 'Good work.');
    res = await api(app, adminCookie).get(`/terms/${ctx.termId}/results-overview`).expect(200);
    expect(res.body.items[0]).toMatchObject({
      scores: { complete: 5, total: 6, percent: 83 },
      comments: { complete: 1, total: 3, percent: 33 },
      status: 'IN_PROGRESS',
      readyToPublish: false,
    });

    // Finish Coker's English and the last two comments: the class is ready.
    await prisma.result.updateMany({
      where: { enrollmentId: ctx.enrollments[2], subjectId: ctx.english },
      data: { exam: 40 },
    });
    await comment(1, 'Keep it up.');
    await comment(2, 'Can do better.');
    res = await api(app, adminCookie).get(`/terms/${ctx.termId}/results-overview`).expect(200);
    expect(res.body.items[0]).toMatchObject({ status: 'READY', readyToPublish: true });
    // A class with one student and nothing entered stays NOT_STARTED.
    expect(res.body.items[1]).toMatchObject({ students: 1, status: 'NOT_STARTED' });
  });

  it('lists, per subject, the teacher and the missing students; per student, what is missing', async () => {
    await enterScores();
    await comment(0, 'Good work.');
    const res = await api(app, adminCookie).get(reviewPath()).expect(200);
    expect(res.body).toMatchObject({ className: 'JSS2 A', status: 'IN_PROGRESS' });
    const [english, math] = res.body.subjects as Array<Record<string, unknown>>;
    expect(english).toMatchObject({
      name: 'English Language',
      teacher: null,
      entered: 2,
      total: 3,
    });
    expect(pluck(english!.missing, 'lastName')).toEqual(['Coker']);
    expect(math).toMatchObject({ entered: 3, total: 3, missing: [] });
    expect((math!.teacher as { phone: string }).phone).toMatch(/^\+234/);

    expect(res.body.students).toEqual([
      expect.objectContaining({
        lastName: 'Adewale',
        complete: true,
        missingComment: false,
        average: 72.5,
        position: 1,
      }),
      expect.objectContaining({
        lastName: 'Bello',
        // Scores are all in, but the class teacher comment is not.
        complete: false,
        missingSubjects: [],
        missingComment: true,
        average: 72.5,
        position: 1,
      }),
      expect.objectContaining({
        lastName: 'Coker',
        complete: false,
        missingSubjects: ['English Language'],
        average: 50,
        position: null,
      }),
    ]);
  });

  it('builds the report card view model with ties, ABS and class averages', async () => {
    await enterScores();
    await comment(0, 'Good work.');
    const res = await api(app, adminCookie).get(cardPath()).expect(200);
    expect(res.body).toMatchObject({
      schemaVersion: 2,
      status: 'DRAFT',
      term: { name: 'First Term', sessionName: '2026/2027', nextTermBegins: '2027-01-04' },
      class: { name: 'JSS2 A', level: 'JSS' },
      student: { surname: 'Adewale', otherNames: 'Aisha' },
      summary: {
        subjectsOffered: 2,
        subjectsComplete: 2,
        totalObtained: 145,
        totalPossible: 200,
        average: 72.5,
        position: 1,
        outOf: 3,
        complete: true,
      },
      comments: { classTeacher: 'Good work.', head: null },
      attendance: { opened: 60 },
      signatures: {
        classTeacher: { image: expect.stringMatching(/^data:image\/png;base64,/) },
        head: { title: 'Head Teacher', image: expect.stringMatching(/^data:image\/png;base64,/) },
      },
      publication: null,
    });
    expect((res.body.affective as Array<{ key: string }>).map((t) => t.key)).toEqual([
      'punctuality',
      'neatness',
      'honesty',
      'cooperation',
      'attentiveness',
      'leadership',
    ]);
    expect(res.body.subjects).toEqual([
      expect.objectContaining({
        name: 'English Language',
        total: 85,
        grade: 'A',
        classAverage: 80,
        position: expect.any(Number),
      }),
      expect.objectContaining({ name: 'Mathematics', test1: 'ABS', total: 60, classAverage: 60 }),
    ]);
    // Only what the card prints: no phone, address, birth date or Student ID.
    expect(JSON.stringify(res.body)).not.toMatch(/\+234|Badagry|2014-05-01|STU\d/);

    const coker = await api(app, adminCookie).get(cardPath(ctx.enrollments[2])).expect(200);
    expect(coker.body.summary).toMatchObject({ position: null, complete: false });
  });

  it('hides position, class average and grade when the settings switch them off', async () => {
    await enterScores();
    await api(app, adminCookie)
      .patch('/settings')
      .send({
        'reportCard.showPosition': false,
        'reportCard.showClassAverage': false,
        'reportCard.showGrade': false,
      })
      .expect(200);
    const res = await api(app, adminCookie).get(cardPath()).expect(200);
    expect(res.body.summary.position).toBeNull();
    expect(res.body.subjects[0]).toMatchObject({ grade: null, position: null, classAverage: null });
    expect(res.body.show).toMatchObject({ position: false, classAverage: false, grade: false });
  });

  it('is 404 for an unknown term, class or enrollment, and for an enrollment in another session', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    await api(app, adminCookie).get(`/terms/${unknown}/results-overview`).expect(404);
    await api(app, adminCookie).get(`/classes/${unknown}/terms/${ctx.termId}/review`).expect(404);
    await api(app, adminCookie).get(cardPath(unknown)).expect(404);
    const later = await createSession(prisma, { startYear: 2027 });
    await api(app, adminCookie)
      .get(`/report-cards/${ctx.enrollments[0]}/${later.termIds[0]}`)
      .expect(404);
  });

  it("gives a student 404 for another student's card and for their own unpublished card", async () => {
    await enterScores();
    const cookie = await login(app, student.loginId, student.password);
    await api(app, cookie).get(cardPath(ctx.enrollments[1])).expect(404);
    await api(app, cookie).get(cardPath(ctx.otherEnrollment)).expect(404);
    await api(app, cookie).get(cardPath()).expect(404);
  });
});
