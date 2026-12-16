import { type NestExpressApplication } from '@nestjs/platform-express';
import { type PrismaService } from '../src/infra/prisma/prisma.service';
import { type RedisService } from '../src/infra/redis/redis.service';
import {
  loadStarterCatalogue,
  STARTER_DEPARTMENTS,
  STARTER_SUBJECTS,
} from '../src/scripts/starter-catalogue';
import { createTestApp } from './utils/create-test-app';
import {
  addClassSubjects,
  createClass,
  createClassTeacher,
  createDepartment,
  createSession,
  createStudentUser,
  createSubject,
  createTeachingAssignment,
  createTeacherUser,
  createUser,
  enroll,
} from './utils/fixtures';
import { api, login, pluck } from './utils/http';
import { resetDatabase } from './utils/reset-database';

describe('classes, departments, subjects and groups (BE-2.2)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let cookie: string;

  beforeAll(async () => {
    ({ app, prisma, redis } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await redis.client.flushdb();
    const admin = await createUser(prisma, { role: 'ADMIN' });
    cookie = await login(app, admin.loginId, admin.password);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('classes', () => {
    it('creates, lists in sortOrder, edits and deactivates', async () => {
      await api(app, cookie)
        .post('/classes')
        .send({ name: 'JSS1', level: 'JSS', sortOrder: 20 })
        .expect(201);
      const nursery = await api(app, cookie)
        .post('/classes')
        .send({ name: 'Nursery 1', level: 'EARLY_YEARS', sortOrder: 1 })
        .expect(201);
      const dup = await api(app, cookie)
        .post('/classes')
        .send({ name: 'jss1', level: 'JSS', sortOrder: 3 })
        .expect(409);
      expect(dup.body.error.code).toBe('DUPLICATE_FIELD');

      const list = await api(app, cookie).get('/classes').expect(200);
      expect(pluck(list.body.items, 'name')).toEqual(['Nursery 1', 'JSS1']);

      await api(app, cookie)
        .patch(`/classes/${nursery.body.id}`)
        .send({ isActive: false })
        .expect(200);
      const active = await api(app, cookie).get('/classes?active=true').expect(200);
      expect(pluck(active.body.items, 'name')).toEqual(['JSS1']);
      const all = await api(app, cookie).get('/classes').expect(200);
      expect(all.body.total).toBe(2);
    });

    it('cannot change level once students are enrolled', async () => {
      const session = await createSession(prisma, { current: true });
      const jss1 = await createClass(prisma, { level: 'JSS' });
      const student = await createStudentUser(prisma);
      await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: jss1.id,
      });
      await api(app, cookie).patch(`/classes/${jss1.id}`).send({ level: 'SSS' }).expect(409);
      await api(app, cookie).patch(`/classes/${jss1.id}`).send({ name: 'JSS 1' }).expect(200);
    });
  });

  describe('delete a class added by mistake (ADR-0025)', () => {
    let superCookie: string;
    beforeEach(async () => {
      const superAdmin = await createUser(prisma, { role: 'SUPER_ADMIN' });
      superCookie = await login(app, superAdmin.loginId, superAdmin.password);
    });

    it('deletes a never-used class with its setup; Admins cannot', async () => {
      const session = await createSession(prisma, { current: true });
      const ss1 = await createClass(prisma, { name: 'SS 1 Typo', level: 'SSS' });
      const [maths, physics] = [await createSubject(prisma), await createSubject(prisma)];
      await addClassSubjects(prisma, ss1.id, session.id, [maths.id, physics.id]);
      await api(app, superCookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'Science', subjectIds: [maths.id, physics.id] })
        .expect(201);
      const teacher = await createTeacherUser(prisma);
      await createTeachingAssignment(prisma, {
        teacherId: teacher.teacherId,
        classId: ss1.id,
        subjectId: maths.id,
        sessionId: session.id,
      });
      await createClassTeacher(prisma, {
        teacherId: teacher.teacherId,
        classId: ss1.id,
        sessionId: session.id,
      });

      // A correction window opened on the empty class leaves a never-published row.
      await prisma.resultPublication.create({
        data: { classId: ss1.id, termId: session.termIds[1] },
      });

      await api(app, cookie).delete(`/classes/${ss1.id}`).expect(403);
      await api(app, superCookie).delete(`/classes/${ss1.id}`).expect(204);

      expect(await prisma.schoolClass.count({ where: { id: ss1.id } })).toBe(0);
      expect(await prisma.classSubject.count()).toBe(0);
      expect(await prisma.subjectGroup.count()).toBe(0);
      expect(await prisma.subjectGroupMember.count()).toBe(0);
      expect(await prisma.teachingAssignment.count()).toBe(0);
      expect(await prisma.classTeacherAssignment.count()).toBe(0);
      expect(await prisma.resultPublication.count()).toBe(0);
      // The subjects and the teacher stay: only the class's own setup goes.
      expect(await prisma.subject.count()).toBe(2);
      expect(await prisma.teacher.count()).toBe(1);

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'class.deleted', entityId: ss1.id },
      });
      expect(audit).toMatchObject({
        entityType: 'SchoolClass',
        before: {
          name: 'SS 1 Typo',
          level: 'SSS',
          subjects: 2,
          subjectGroups: 1,
          teachingAssignments: 1,
          classTeacherAssignments: 1,
        },
      });

      // The name is free again, and a second delete finds nothing.
      await api(app, superCookie)
        .post('/classes')
        .send({ name: 'SS 1 Typo', level: 'SSS', sortOrder: 40 })
        .expect(201);
      await api(app, superCookie).delete(`/classes/${ss1.id}`).expect(404);
    });

    it('refuses a class students were placed in, even past sessions', async () => {
      const past = await createSession(prisma, { startYear: 2025 });
      await createSession(prisma, { current: true });
      const jss1 = await createClass(prisma, { name: 'JSS1' });
      const student = await createStudentUser(prisma);
      await enroll(prisma, { studentId: student.studentId, sessionId: past.id, classId: jss1.id });

      const res = await api(app, superCookie).delete(`/classes/${jss1.id}`).expect(409);
      expect(res.body.error).toMatchObject({
        code: 'CONFLICT',
        message:
          'Students have been placed in it, so JSS1 cannot be deleted. Deactivate it instead.',
      });
      expect(await prisma.schoolClass.count({ where: { id: jss1.id } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'class.deleted' } })).toBe(0);
    });

    it('refuses a class with a publication or that a promotion moves students into', async () => {
      const session = await createSession(prisma, { current: true });
      const admin = await createUser(prisma, { role: 'ADMIN' });
      const published = await createClass(prisma, { name: 'JSS2' });
      // Published once, then unpublished: still history.
      await prisma.resultPublication.create({
        data: {
          classId: published.id,
          termId: session.termIds[0],
          status: 'UNPUBLISHED',
          version: 1,
        },
      });
      const res = await api(app, superCookie).delete(`/classes/${published.id}`).expect(409);
      expect(res.body.error.message).toMatch(/^Results have been published for it/);

      const from = await createClass(prisma, { name: 'JSS3' });
      const to = await createClass(prisma, { name: 'SS1', level: 'SSS' });
      const student = await createStudentUser(prisma);
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: from.id,
      });
      await prisma.promotionDecision.create({
        data: { enrollmentId, outcome: 'PROMOTED', nextClassId: to.id, decidedById: admin.id },
      });
      const res2 = await api(app, superCookie).delete(`/classes/${to.id}`).expect(409);
      expect(res2.body.error.message).toMatch(/^A promotion moves students into it/);
    });
  });

  describe('delete a department added by mistake (ADR-0025)', () => {
    it('deletes an unused department and frees its name', async () => {
      const dept = await createDepartment(prisma, 'Sceince');
      await api(app, cookie).delete(`/departments/${dept.id}`).expect(204);
      expect(await prisma.department.count()).toBe(0);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'department.deleted', entityId: dept.id },
      });
      expect(audit).toMatchObject({ entityType: 'Department', before: { name: 'Sceince' } });
      await api(app, cookie).post('/departments').send({ name: 'Sceince' }).expect(201);
      await api(app, cookie).delete(`/departments/${dept.id}`).expect(404);
    });

    it('refuses a department a student was ever placed in', async () => {
      const session = await createSession(prisma, { current: true });
      const ss1 = await createClass(prisma, { level: 'SSS' });
      const dept = await createDepartment(prisma, 'Science');
      const student = await createStudentUser(prisma);
      await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: ss1.id,
        departmentId: dept.id,
      });
      const res = await api(app, cookie).delete(`/departments/${dept.id}`).expect(409);
      expect(res.body.error).toMatchObject({
        code: 'CONFLICT',
        message:
          '1 class place uses Science, so it cannot be deleted. Rename it instead, or move those students to another department first.',
      });
      expect(await prisma.department.count()).toBe(1);
    });
  });

  describe('departments and subjects', () => {
    it('manages departments', async () => {
      const res = await api(app, cookie).post('/departments').send({ name: 'Science' }).expect(201);
      await api(app, cookie).post('/departments').send({ name: 'science' }).expect(409);
      await api(app, cookie)
        .patch(`/departments/${res.body.id}`)
        .send({ name: 'Sciences' })
        .expect(200);
      const list = await api(app, cookie).get('/departments').expect(200);
      expect(list.body.items).toEqual([{ id: res.body.id, name: 'Sciences' }]);
    });

    it('hides deactivated subjects from GET /subjects?active=true', async () => {
      const chem = await api(app, cookie)
        .post('/subjects')
        .send({ name: 'Chemistry', code: 'chm' })
        .expect(201);
      expect(chem.body).toMatchObject({ code: 'CHM', isActive: true });
      await api(app, cookie).post('/subjects').send({ name: 'Physics' }).expect(201);
      await api(app, cookie).post('/subjects').send({ name: 'Biology', code: 'CHM' }).expect(409);
      await api(app, cookie)
        .patch(`/subjects/${chem.body.id}`)
        .send({ isActive: false })
        .expect(200);

      const active = await api(app, cookie).get('/subjects?active=true').expect(200);
      expect(pluck(active.body.items, 'name')).toEqual(['Physics']);
      const all = await api(app, cookie).get('/subjects').expect(200);
      expect(all.body.total).toBe(2);
      const search = await api(app, cookie).get('/subjects?q=chm').expect(200);
      expect(pluck(search.body.items, 'name')).toEqual(['Chemistry']);
    });
  });

  describe('class subjects', () => {
    it('replaces the list, keeps order and defaults to the current session', async () => {
      const session = await createSession(prisma, { current: true });
      const jss1 = await createClass(prisma, { level: 'JSS' });
      const [maths, english, basic] = await Promise.all([
        createSubject(prisma, 'Mathematics'),
        createSubject(prisma, 'English Language'),
        createSubject(prisma, 'Basic Science'),
      ]);
      const put = await api(app, cookie)
        .put(`/classes/${jss1.id}/subjects`)
        .send({
          sessionId: session.id,
          subjects: [
            { subjectId: english.id, sortOrder: 1 },
            { subjectId: maths.id, sortOrder: 2 },
          ],
        })
        .expect(200);
      expect(pluck(put.body.subjects, 'name')).toEqual(['English Language', 'Mathematics']);

      await api(app, cookie)
        .put(`/classes/${jss1.id}/subjects`)
        .send({
          sessionId: session.id,
          subjects: [
            { subjectId: maths.id, sortOrder: 1 },
            { subjectId: basic.id, sortOrder: 2 },
          ],
        })
        .expect(200);
      const get = await api(app, cookie).get(`/classes/${jss1.id}/subjects`).expect(200);
      expect(get.body).toMatchObject({ sessionId: session.id });
      expect(pluck(get.body.subjects, 'name')).toEqual(['Mathematics', 'Basic Science']);

      const audit = await prisma.auditLog.findMany({ where: { action: 'classSubjects.changed' } });
      expect(audit).toHaveLength(2);
    });

    it('rejects deactivated or unknown subjects but keeps one already on the list', async () => {
      const session = await createSession(prisma, { current: true });
      const jss1 = await createClass(prisma);
      const old = await createSubject(prisma, 'Old Subject');
      await api(app, cookie)
        .put(`/classes/${jss1.id}/subjects`)
        .send({ sessionId: session.id, subjects: [{ subjectId: old.id, sortOrder: 1 }] })
        .expect(200);
      await prisma.subject.update({ where: { id: old.id }, data: { isActive: false } });
      const fresh = await createSubject(prisma, 'Another Old');
      await prisma.subject.update({ where: { id: fresh.id }, data: { isActive: false } });

      await api(app, cookie)
        .put(`/classes/${jss1.id}/subjects`)
        .send({ sessionId: session.id, subjects: [{ subjectId: old.id, sortOrder: 2 }] })
        .expect(200);
      const res = await api(app, cookie)
        .put(`/classes/${jss1.id}/subjects`)
        .send({
          sessionId: session.id,
          subjects: [
            { subjectId: old.id, sortOrder: 1 },
            { subjectId: fresh.id, sortOrder: 2 },
          ],
        })
        .expect(400);
      expect(res.body.error.details[0].path).toEqual(['subjects', 1, 'subjectId']);
    });

    it('removing a subject drops it from groups and students and ends its assignment', async () => {
      const session = await createSession(prisma, { current: true });
      const ss1 = await createClass(prisma, { level: 'SSS' });
      const dept = await createDepartment(prisma);
      const [agric, fishery, maths] = await Promise.all([
        createSubject(prisma, 'Agricultural Science'),
        createSubject(prisma, 'Fishery'),
        createSubject(prisma, 'Mathematics'),
      ]);
      await api(app, cookie)
        .put(`/classes/${ss1.id}/subjects`)
        .send({
          sessionId: session.id,
          subjects: [agric, fishery, maths].map((s, i) => ({ subjectId: s.id, sortOrder: i })),
        })
        .expect(200);
      await api(app, cookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'Agric/Fishery', subjectIds: [agric.id, fishery.id] })
        .expect(201);
      const student = await createStudentUser(prisma);
      const enrollmentId = await enroll(prisma, {
        studentId: student.studentId,
        sessionId: session.id,
        classId: ss1.id,
        departmentId: dept.id,
      });
      await prisma.studentSubject.create({ data: { enrollmentId, subjectId: fishery.id } });
      const teacher = await createTeacherUser(prisma);
      await prisma.teachingAssignment.create({
        data: {
          teacherId: teacher.teacherId,
          classId: ss1.id,
          subjectId: fishery.id,
          sessionId: session.id,
        },
      });

      await api(app, cookie)
        .put(`/classes/${ss1.id}/subjects`)
        .send({
          sessionId: session.id,
          subjects: [agric, maths].map((s, i) => ({ subjectId: s.id, sortOrder: i })),
        })
        .expect(200);
      expect(await prisma.subjectGroupMember.count({ where: { subjectId: fishery.id } })).toBe(0);
      expect(await prisma.studentSubject.count({ where: { enrollmentId } })).toBe(0);
      expect(await prisma.teachingAssignment.count({ where: { endedAt: null } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: 'assignment.ended' } })).toBe(1);
    });

    it('copies missing subjects from another session', async () => {
      const previous = await createSession(prisma, { startYear: 2025 });
      const current = await createSession(prisma, { current: true });
      const jss1 = await createClass(prisma);
      const [maths, english, retired] = await Promise.all([
        createSubject(prisma, 'Mathematics'),
        createSubject(prisma, 'English Language'),
        createSubject(prisma, 'Retired'),
      ]);
      await prisma.classSubject.createMany({
        data: [maths, english, retired].map((s, i) => ({
          classId: jss1.id,
          sessionId: previous.id,
          subjectId: s.id,
          sortOrder: i + 1,
        })),
      });
      await prisma.subject.update({ where: { id: retired.id }, data: { isActive: false } });
      await prisma.classSubject.create({
        data: { classId: jss1.id, sessionId: current.id, subjectId: maths.id, sortOrder: 1 },
      });
      const res = await api(app, cookie)
        .post(`/classes/${jss1.id}/subjects/copy-from`)
        .send({ fromSessionId: previous.id, toSessionId: current.id })
        .expect(200);
      expect(pluck(res.body.subjects, 'name')).toEqual(['Mathematics', 'English Language']);
    });
  });

  describe('subject groups', () => {
    async function ssClass() {
      const session = await createSession(prisma, { current: true });
      const ss1 = await createClass(prisma, { level: 'SSS' });
      const [agric, fishery, lit, crs] = await Promise.all([
        createSubject(prisma, 'Agricultural Science'),
        createSubject(prisma, 'Fishery'),
        createSubject(prisma, 'Literature'),
        createSubject(prisma, 'CRS'),
      ]);
      await prisma.classSubject.createMany({
        data: [agric, fishery, lit].map((s, i) => ({
          classId: ss1.id,
          sessionId: session.id,
          subjectId: s.id,
          sortOrder: i,
        })),
      });
      return { session, ss1, agric, fishery, lit, crs };
    }

    it('validates SS only, membership of the class list and one group per subject', async () => {
      const { session, ss1, agric, fishery, lit, crs } = await ssClass();
      const jss1 = await createClass(prisma, { level: 'JSS' });
      await api(app, cookie)
        .post(`/classes/${jss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'G', subjectIds: [agric.id, fishery.id] })
        .expect(400);
      await api(app, cookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'Lit/CRS', subjectIds: [lit.id, crs.id] })
        .expect(400);
      await api(app, cookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'One', subjectIds: [agric.id] })
        .expect(400);
      const group = await api(app, cookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'Agric/Fishery', subjectIds: [agric.id, fishery.id] })
        .expect(201);
      expect(pluck(group.body.subjects, 'name')).toEqual(['Agricultural Science', 'Fishery']);
      const taken = await api(app, cookie)
        .post(`/classes/${ss1.id}/subject-groups`)
        .send({ sessionId: session.id, name: 'Other', subjectIds: [fishery.id, lit.id] })
        .expect(409);
      expect(taken.body.error.message).toBe('Fishery is already in the group Agric/Fishery.');

      await api(app, cookie)
        .patch(`/subject-groups/${group.body.id}`)
        .send({ subjectIds: [agric.id, fishery.id, lit.id] })
        .expect(200);
      const list = await api(app, cookie).get(`/classes/${ss1.id}/subject-groups`).expect(200);
      expect(list.body.items[0].subjects).toHaveLength(3);
      const subjects = await api(app, cookie).get(`/classes/${ss1.id}/subjects`).expect(200);
      expect(new Set(pluck(subjects.body.subjects, 'groupId'))).toEqual(new Set([group.body.id]));

      await api(app, cookie).delete(`/subject-groups/${group.body.id}`).expect(204);
      await api(app, cookie).delete(`/subject-groups/${group.body.id}`).expect(404);
    });
  });

  describe('starter catalogue (db:catalogue)', () => {
    it('offers subjects and departments to pick from without attaching any to a class', async () => {
      await createClass(prisma, { name: 'JSS1', level: 'JSS' });
      await createSubject(prisma, 'Mathematics'); // already there: kept, not duplicated

      const first = await loadStarterCatalogue(prisma);
      expect(first).toEqual({
        subjects: STARTER_SUBJECTS.length - 1,
        departments: STARTER_DEPARTMENTS.length,
      });
      expect(await loadStarterCatalogue(prisma)).toEqual({ subjects: 0, departments: 0 });

      expect(await prisma.subject.count()).toBe(STARTER_SUBJECTS.length);
      expect(await prisma.classSubject.count()).toBe(0);
      const departments = await api(app, cookie).get('/departments').expect(200);
      expect(pluck(departments.body.items, 'name').sort()).toEqual([
        'Business',
        'Humanities',
        'Science',
      ]);
    });
  });
});
