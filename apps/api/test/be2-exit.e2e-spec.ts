import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { EnrollmentService } from '../src/modules/enrollments/enrollment.service';
import { createTestApp } from './utils/create-test-app';
import { createTeacherUser, createUser } from './utils/fixtures';
import { api, login } from './utils/http';
import { resetDatabase } from './utils/reset-database';

/**
 * BE-2 exit criteria, through the API only: an Admin sets up 2026/2027 with First Term active,
 * classes, subject lists, an SS group, students and teacher assignments. A teacher then sees
 * only their own assignments and cannot read a class list; subjectsOffered is right for SS
 * and non-SS students.
 */
describe('BE-2 exit flow', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
    await resetDatabase(prisma);
    await redis.client.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  it('works end to end', async () => {
    const admin = await createUser(prisma, { role: 'ADMIN' });
    const a = api(app, await login(app, admin.loginId, admin.password));

    // Session and active term.
    const session = await a
      .post('/sessions')
      .send({ name: '2026/2027', startDate: '2026-09-01', endDate: '2027-07-31' })
      .expect(201);
    const sessionId = session.body.id as string;
    const firstTerm = session.body.terms[0].id as string;
    await a
      .patch(`/terms/${firstTerm}`)
      .send({ startDate: '2026-09-07', endDate: '2026-12-11', nextTermBegins: '2027-01-04' })
      .expect(200);
    await a.post(`/terms/${firstTerm}/activate`).expect(200);

    // Classes, subjects, departments.
    const classes: Record<string, string> = {};
    for (const [i, [name, level]] of (
      [
        ['Primary 1', 'PRIMARY'],
        ['SS1', 'SSS'],
        ['SS2', 'SSS'],
      ] as const
    ).entries()) {
      classes[name] = (
        await a
          .post('/classes')
          .send({ name, level, sortOrder: i + 1 })
          .expect(201)
      ).body.id;
    }
    const subjects: Record<string, string> = {};
    for (const name of ['English', 'Mathematics', 'Chemistry', 'Agricultural Science', 'Fishery']) {
      subjects[name] = (await a.post('/subjects').send({ name }).expect(201)).body.id;
    }
    const science = (await a.post('/departments').send({ name: 'Science' }).expect(201)).body
      .id as string;

    const list = (names: string[]) =>
      names.map((n, i) => ({ subjectId: subjects[n]!, sortOrder: i + 1 }));
    await a
      .put(`/classes/${classes['Primary 1']}/subjects`)
      .send({ sessionId, subjects: list(['English', 'Mathematics']) })
      .expect(200);
    const ssList = list(['English', 'Mathematics', 'Chemistry', 'Agricultural Science', 'Fishery']);
    await a
      .put(`/classes/${classes.SS1}/subjects`)
      .send({ sessionId, subjects: ssList })
      .expect(200);
    await a
      .post(`/classes/${classes.SS2}/subjects/copy-from`)
      .send({ fromSessionId: sessionId, toSessionId: sessionId })
      .expect(400);
    await a
      .put(`/classes/${classes.SS2}/subjects`)
      .send({ sessionId, subjects: ssList })
      .expect(200);
    await a
      .post(`/classes/${classes.SS1}/subject-groups`)
      .send({
        sessionId,
        name: 'Agric/Fishery',
        subjectIds: [subjects['Agricultural Science'], subjects.Fishery],
      })
      .expect(201);

    // Students (enrolled in the current session on creation).
    const student = (n: number, classId: string, departmentId?: string) =>
      a
        .post('/students')
        .send({
          studentNumber: `STU-${n}`,
          admissionNumber: `ASA/2026/${n}`,
          firstName: 'Pupil',
          lastName: n === 1 ? 'Okafor' : 'Bello',
          dateOfBirth: '2012-03-04',
          parentPhone: '08031234567',
          homeAddress: '1 School Road, Agbara',
          stateOfOrigin: 'Ogun',
          classId,
          departmentId,
        })
        .expect(201);
    type Created = { currentEnrollment: { id: string } };
    const pupil = (await student(1, classes['Primary 1']!)).body.student as Created;
    const ss = (await student(2, classes.SS1!, science)).body.student as Created;
    await a
      .put(`/classes/${classes.SS1}/subject-matrix`)
      .send({
        sessionId,
        rows: [
          {
            enrollmentId: ss.currentEnrollment.id,
            subjectIds: [subjects.English, subjects.Chemistry, subjects.Fishery],
          },
        ],
      })
      .expect(200);

    // Teachers: one class teacher of SS1 teaching Chemistry in SS1 and SS2; another for English.
    const chem = await createTeacherUser(prisma);
    const eng = await createTeacherUser(prisma);
    await a
      .post('/teaching-assignments/bulk')
      .send({
        teacherId: chem.teacherId,
        sessionId,
        items: [classes.SS1, classes.SS2].map((classId) => ({
          classId,
          subjectId: subjects.Chemistry,
        })),
      })
      .expect(201);
    await a
      .put(`/classes/${classes.SS1}/class-teacher`)
      .send({ teacherId: chem.teacherId, sessionId })
      .expect(200);
    await a
      .post('/teaching-assignments')
      .send({
        teacherId: eng.teacherId,
        classId: classes['Primary 1'],
        subjectId: subjects.English,
        sessionId,
      })
      .expect(201);

    // The teacher sees exactly their own work and cannot read class lists.
    const t = api(app, await login(app, chem.loginId, chem.password));
    const context = await t.get('/academic-context').expect(200);
    expect(context.body).toMatchObject({
      activeSession: { name: '2026/2027' },
      activeTerm: { name: 'First Term' },
    });
    const mine = await t.get('/me/assignments').expect(200);
    const items = mine.body.items as {
      className: string;
      subjectName: string;
      studentCount: number;
    }[];
    expect(items.map((x) => [x.className, x.subjectName, x.studentCount])).toEqual([
      ['SS1', 'Chemistry', 1],
      ['SS2', 'Chemistry', 0],
    ]);
    expect((await t.get('/me/class-teacher').expect(200)).body.items).toHaveLength(1);
    await t.get(`/classes/${classes['Primary 1']}/students`).expect(403);
    await t.get(`/classes/${classes.SS1}/students`).expect(403);

    // subjectsOffered: derived for Primary, chosen for SS.
    const enrollments = app.get(EnrollmentService);
    expect(
      (await enrollments.subjectsOffered(pupil.currentEnrollment.id)).map((x) => x.name),
    ).toEqual(['English', 'Mathematics']);
    expect((await enrollments.subjectsOffered(ss.currentEnrollment.id)).map((x) => x.name)).toEqual(
      ['English', 'Chemistry', 'Fishery'],
    );
  });
});
