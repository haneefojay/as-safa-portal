import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import { EnrollmentService } from '../src/modules/enrollments/enrollment.service';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createDepartment,
  createSession,
  createStudentUser,
  createSubject,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('enrollments and SS subject selection (BE-2.4)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let cookie: string;
  let s: Awaited<ReturnType<typeof buildSchool>>;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
    s = await buildSchool();
  });

  afterAll(async () => {
    await app.close();
  });

  async function buildSchool() {
    const previous = await createSession(prisma, { startYear: 2025 });
    const session = await createSession(prisma, { current: true });
    const jss1 = await createClass(prisma, { name: 'JSS1', level: 'JSS', sortOrder: 21 });
    const jss2 = await createClass(prisma, { name: 'JSS2', level: 'JSS', sortOrder: 22 });
    const ss1 = await createClass(prisma, { name: 'SS1', level: 'SSS', sortOrder: 31 });
    const ss2 = await createClass(prisma, { name: 'SS2', level: 'SSS', sortOrder: 32 });
    type S = Awaited<ReturnType<typeof createSubject>>;
    const [maths, english, agric, fishery, chemistry, lit] = (await Promise.all(
      ['Mathematics', 'English', 'Agricultural Science', 'Fishery', 'Chemistry', 'Literature'].map(
        (n) => createSubject(prisma, n),
      ),
    )) as [S, S, S, S, S, S];
    await addClassSubjects(prisma, jss1.id, session.id, [english.id, maths.id]);
    await addClassSubjects(prisma, ss1.id, session.id, [
      english.id,
      maths.id,
      agric.id,
      fishery.id,
      chemistry.id,
    ]);
    await addClassSubjects(prisma, ss2.id, session.id, [english.id, maths.id, chemistry.id]);
    const group = await prisma.subjectGroup.create({
      data: {
        classId: ss1.id,
        sessionId: session.id,
        name: 'Agric/Fishery',
        members: { create: [{ subjectId: agric.id }, { subjectId: fishery.id }] },
      },
    });
    const science = await createDepartment(prisma, 'Science');
    return {
      previous,
      session,
      jss1,
      jss2,
      ss1,
      ss2,
      maths,
      english,
      agric,
      fishery,
      chemistry,
      lit,
      group,
      science,
    };
  }

  async function ssStudent(classId = s.ss1.id, sessionId = s.session.id) {
    const student = await createStudentUser(prisma);
    const enrollmentId = await enroll(prisma, {
      studentId: student.studentId,
      sessionId,
      classId,
      departmentId: s.science.id,
    });
    return { student, enrollmentId };
  }

  describe('POST /enrollments and PATCH', () => {
    it('enrolls; SS needs a department, other classes take none; one per session', async () => {
      const student = await createStudentUser(prisma);
      const base = { studentId: student.studentId, sessionId: s.session.id };
      const noDept = await api(app, cookie)
        .post('/enrollments')
        .send({ ...base, classId: s.ss1.id })
        .expect(400);
      expect(noDept.body.error.details[0].path).toEqual(['departmentId']);
      await api(app, cookie)
        .post('/enrollments')
        .send({ ...base, classId: s.jss1.id, departmentId: s.science.id })
        .expect(400);
      const res = await api(app, cookie)
        .post('/enrollments')
        .send({ ...base, classId: s.jss1.id })
        .expect(201);
      expect(res.body).toMatchObject({
        className: 'JSS1',
        sessionName: '2026/2027',
        departmentId: null,
      });
      const dup = await api(app, cookie)
        .post('/enrollments')
        .send({ ...base, classId: s.jss2.id })
        .expect(409);
      expect(dup.body.error.message).toContain('already in JSS1 for 2026/2027');
      expect(await prisma.auditLog.count({ where: { action: 'enrollment.changed' } })).toBe(1);
    });

    it('moves class; SS to SS keeps only subjects the new class offers', async () => {
      const { enrollmentId } = await ssStudent();
      await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [s.english.id, s.agric.id, s.chemistry.id] })
        .expect(200);
      const moved = await api(app, cookie)
        .patch(`/enrollments/${enrollmentId}`)
        .send({ classId: s.ss2.id })
        .expect(200);
      expect(moved.body).toMatchObject({ className: 'SS2', departmentName: 'Science' });
      const subjects = await api(app, cookie)
        .get(`/enrollments/${enrollmentId}/subjects`)
        .expect(200);
      expect(pluck(subjects.body.offered, 'name')).toEqual(['English', 'Chemistry']);

      // Leaving SS clears the department and the chosen subjects.
      const toJss = await api(app, cookie)
        .patch(`/enrollments/${enrollmentId}`)
        .send({ classId: s.jss1.id })
        .expect(200);
      expect(toJss.body).toMatchObject({ className: 'JSS1', departmentId: null });
      expect(await prisma.studentSubject.count({ where: { enrollmentId } })).toBe(0);
      // Back into SS needs a department.
      await api(app, cookie)
        .patch(`/enrollments/${enrollmentId}`)
        .send({ classId: s.ss1.id })
        .expect(400);
    });
  });

  describe('subjects', () => {
    it('non-SS students automatically offer every class subject', async () => {
      const student = await createStudentUser(prisma);
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: s.session.id,
        classId: s.jss1.id,
      });
      const res = await api(app, cookie).get(`/enrollments/${enrollmentId}/subjects`).expect(200);
      expect(res.body).toMatchObject({ derived: true, groups: [], warnings: [] });
      expect(pluck(res.body.offered, 'name')).toEqual(['English', 'Mathematics']);
      const put = await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [] })
        .expect(400);
      expect(put.body.error.code).toBe('SUBJECTS_DERIVED_FOR_CLASS');
    });

    it('SS: Agric and Fishery together is a conflict; none from the group is a warning', async () => {
      const { enrollmentId } = await ssStudent();
      const conflict = await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [s.agric.id, s.fishery.id] })
        .expect(409);
      expect(conflict.body.error.code).toBe('SUBJECT_GROUP_CONFLICT');
      expect(conflict.body.error.message).toBe('Choose only one of Agricultural Science, Fishery.');

      const notOffered = await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [s.english.id, s.lit.id] })
        .expect(400);
      expect(notOffered.body.error.details[0].path).toEqual(['subjectIds', 1]);

      const ok = await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [s.maths.id, s.english.id] })
        .expect(200);
      expect(ok.body.derived).toBe(false);
      expect(pluck(ok.body.offered, 'name')).toEqual(['English', 'Mathematics']);
      expect(ok.body.warnings).toEqual([
        {
          groupId: s.group.id,
          groupName: 'Agric/Fishery',
          message: 'No subject chosen from Agric/Fishery.',
        },
      ]);
      expect(
        await prisma.auditLog.count({ where: { action: 'enrollment.subjects.changed' } }),
      ).toBe(1);
      // Unchanged: no audit noise.
      await api(app, cookie)
        .put(`/enrollments/${enrollmentId}/subjects`)
        .send({ subjectIds: [s.english.id, s.maths.id] })
        .expect(200);
      expect(
        await prisma.auditLog.count({ where: { action: 'enrollment.subjects.changed' } }),
      ).toBe(1);
    });

    it("copies the previous session's subjects that the class still offers", async () => {
      const { student, enrollmentId } = await ssStudent();
      await addClassSubjects(prisma, s.ss1.id, s.previous.id, [
        s.english.id,
        s.lit.id,
        s.fishery.id,
      ]);
      const old = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: s.previous.id,
        classId: s.ss1.id,
        departmentId: s.science.id,
      });
      await prisma.studentSubject.createMany({
        data: [s.english.id, s.lit.id, s.fishery.id].map((subjectId) => ({
          enrollmentId: old,
          subjectId,
        })),
      });
      const res = await api(app, cookie)
        .post(`/enrollments/${enrollmentId}/subjects/copy-previous`)
        .send({})
        .expect(200);
      expect(pluck(res.body.offered, 'name')).toEqual(['English', 'Fishery']);

      const fresh = await ssStudent();
      await api(app, cookie)
        .post(`/enrollments/${fresh.enrollmentId}/subjects/copy-previous`)
        .send({})
        .expect(409);
    });
  });

  describe('subject matrix', () => {
    it('returns students × subjects with warnings', async () => {
      const a = await ssStudent();
      await prisma.studentSubject.create({
        data: { enrollmentId: a.enrollmentId, subjectId: s.agric.id },
      });
      await ssStudent();
      // A withdrawn (deactivated) student is not offered subject choices.
      const withdrawn = await ssStudent();
      await prisma.student.update({
        where: { id: withdrawn.student.studentId },
        data: { status: 'WITHDRAWN' },
      });
      const res = await api(app, cookie).get(`/classes/${s.ss1.id}/subject-matrix`).expect(200);
      expect(pluck(res.body.subjects, 'name')).toEqual([
        'English',
        'Mathematics',
        'Agricultural Science',
        'Fishery',
        'Chemistry',
      ]);
      expect(res.body.groups).toEqual([
        {
          id: s.group.id,
          name: 'Agric/Fishery',
          subjectIds: expect.arrayContaining([s.agric.id, s.fishery.id]),
        },
      ]);
      expect(res.body.rows).toHaveLength(2);
      const warnings = pluck<unknown[]>(res.body.rows, 'warnings');
      expect(warnings.filter((w) => w.length > 0)).toHaveLength(1);
      await api(app, cookie).get(`/classes/${s.jss1.id}/subject-matrix`).expect(400);
    });

    it("offers each row's previous-session subjects that the class still offers", async () => {
      const { student, enrollmentId } = await ssStudent();
      await addClassSubjects(prisma, s.ss1.id, s.previous.id, [
        s.english.id,
        s.lit.id,
        s.fishery.id,
      ]);
      const old = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: s.previous.id,
        classId: s.ss1.id,
        departmentId: s.science.id,
      });
      await prisma.studentSubject.createMany({
        data: [s.lit.id, s.fishery.id, s.english.id].map((subjectId) => ({
          enrollmentId: old,
          subjectId,
        })),
      });
      const fresh = await ssStudent();
      const res = await api(app, cookie).get(`/classes/${s.ss1.id}/subject-matrix`).expect(200);
      const rows = res.body.rows as { enrollmentId: string; previousSubjectIds: string[] }[];
      // Literature is no longer offered by SS1; the rest come back in the class's order.
      expect(rows.find((r) => r.enrollmentId === enrollmentId)?.previousSubjectIds).toEqual([
        s.english.id,
        s.fishery.id,
      ]);
      expect(rows.find((r) => r.enrollmentId === fresh.enrollmentId)?.previousSubjectIds).toEqual(
        [],
      );
    });

    it("one bad row returns that row's error and saves nothing", async () => {
      const a = await ssStudent();
      const b = await ssStudent();
      const other = await ssStudent(s.ss2.id);
      const res = await api(app, cookie)
        .put(`/classes/${s.ss1.id}/subject-matrix`)
        .send({
          sessionId: s.session.id,
          rows: [
            { enrollmentId: a.enrollmentId, subjectIds: [s.english.id, s.agric.id] },
            { enrollmentId: b.enrollmentId, subjectIds: [s.agric.id, s.fishery.id] },
            { enrollmentId: other.enrollmentId, subjectIds: [s.english.id] },
          ],
        })
        .expect(400);
      expect(res.body.error.details).toEqual([
        {
          path: ['rows', 1, 'subjectIds'],
          message: 'Choose only one of Agricultural Science, Fishery.',
        },
        {
          path: ['rows', 2, 'enrollmentId'],
          message: 'This student is not in this class for the session.',
        },
      ]);
      expect(await prisma.studentSubject.count()).toBe(0);

      const ok = await api(app, cookie)
        .put(`/classes/${s.ss1.id}/subject-matrix`)
        .send({
          sessionId: s.session.id,
          rows: [
            { enrollmentId: a.enrollmentId, subjectIds: [s.english.id, s.agric.id] },
            { enrollmentId: b.enrollmentId, subjectIds: [s.fishery.id, s.maths.id] },
          ],
        })
        .expect(200);
      const rows = ok.body.rows as { enrollmentId: string; subjectIds: string[] }[];
      expect(rows.find((r) => r.enrollmentId === b.enrollmentId)!.subjectIds).toEqual([
        s.maths.id,
        s.fishery.id,
      ]);
      expect(
        await prisma.auditLog.count({ where: { action: 'enrollment.subjects.changed' } }),
      ).toBe(2);
    });
  });

  describe('class students and POST /students', () => {
    it('lists the class with department and SS subject count', async () => {
      const a = await ssStudent();
      await prisma.studentSubject.create({
        data: { enrollmentId: a.enrollmentId, subjectId: s.english.id },
      });
      const res = await api(app, cookie).get(`/classes/${s.ss1.id}/students`).expect(200);
      expect(res.body.items).toEqual([
        expect.objectContaining({
          enrollmentId: a.enrollmentId,
          departmentName: 'Science',
          subjectCount: 1,
        }),
      ]);
      const previousSession = await api(app, cookie)
        .get(`/classes/${s.ss1.id}/students?sessionId=${s.previous.id}`)
        .expect(200);
      expect(previousSession.body.items).toEqual([]);
    });

    it('creates the enrollment for the current session with the student', async () => {
      const body = {
        studentNumber: 'STU-77',
        admissionNumber: 'ASA/2026/077',
        firstName: 'Tolu',
        lastName: 'Ade',
        dateOfBirth: '2010-02-03',
        parentPhone: '08031234567',
        homeAddress: '3 School Road, Igbesa',
        stateOfOrigin: 'Ogun',
      };
      const missingDept = await api(app, cookie)
        .post('/students')
        .send({ ...body, classId: s.ss1.id })
        .expect(400);
      expect(missingDept.body.error.details[0].path).toEqual(['departmentId']);
      expect(await prisma.student.count()).toBe(0);
      const res = await api(app, cookie)
        .post('/students')
        .send({ ...body, classId: s.ss1.id, departmentId: s.science.id })
        .expect(201);
      expect(res.body.student.currentEnrollment).toMatchObject({
        className: 'SS1',
        departmentName: 'Science',
      });
      const list = await api(app, cookie).get(`/students?classId=${s.ss1.id}`).expect(200);
      expect(list.body.items).toEqual([
        expect.objectContaining({ admissionNumber: 'ASA/2026/077', className: 'SS1' }),
      ]);
      const other = await api(app, cookie).get(`/students?classId=${s.jss1.id}`).expect(200);
      expect(other.body.total).toBe(0);

      await prisma.academicSession.updateMany({ data: { status: 'UPCOMING' } });
      const noSession = await api(app, cookie)
        .post('/students')
        .send({
          ...body,
          studentNumber: 'STU-78',
          admissionNumber: 'ASA/2026/078',
          classId: s.jss1.id,
        })
        .expect(409);
      expect(noSession.body.error.code).toBe('NO_CURRENT_SESSION');
    });
  });

  describe('subjectsOffered (used by score sheets in BE-4)', () => {
    it('derives non-SS subjects and reads SS choices, in class order', async () => {
      const service = app.get(EnrollmentService);
      const jssStudent = await createStudentUser(prisma);
      const jssEnrollment = await enroll(prisma, {
        studentId: jssStudent.studentId,
        sessionId: s.session.id,
        classId: s.jss1.id,
      });
      const ss = await ssStudent();
      await prisma.studentSubject.createMany({
        data: [s.chemistry.id, s.english.id].map((subjectId) => ({
          enrollmentId: ss.enrollmentId,
          subjectId,
        })),
      });
      expect((await service.subjectsOffered(jssEnrollment)).map((x) => x.name)).toEqual([
        'English',
        'Mathematics',
      ]);
      expect((await service.subjectsOffered(ss.enrollmentId)).map((x) => x.name)).toEqual([
        'English',
        'Chemistry',
      ]);
      const byClass = await service.subjectsOfferedForClass(s.ss1.id, s.session.id);
      expect(byClass.get(ss.enrollmentId)!.map((x) => x.name)).toEqual(['English', 'Chemistry']);
    });
  });
});
