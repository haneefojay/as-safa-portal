import { Role } from '@asafa/shared';
import { type PrismaService } from '../../infra/prisma/prisma.service';
import { PolicyService } from './policy.service';

const STUDENT_ID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
const user = (role: Role, userId = 'user-1') => ({ role, userId });
const activeTerm = {
  id: 't',
  name: 'First Term',
  number: 1,
  sessionId: 's1',
  isActive: true,
  nextTermBegins: null,
  session: { name: '2026/2027' },
};
const scoreScope = { classId: 'c', subjectId: 'sub', termId: 't' };

/** ADR-0007 scope rules. BE-2 and BE-4 extend this as the method bodies land. */
describe('PolicyService', () => {
  const findFirst = jest.fn();
  const teachingCount = jest.fn();
  const classTeacherCount = jest.fn();
  const termFindUnique = jest.fn();
  const classTeacherFindFirst = jest.fn();
  const enrollmentCount = jest.fn();
  const publicationFindUnique = jest.fn();
  const snapshotFindFirst = jest.fn();
  const policy = new PolicyService({
    student: { findFirst },
    term: { findUnique: termFindUnique },
    enrollment: { count: enrollmentCount },
    resultPublication: { findUnique: publicationFindUnique },
    reportCardSnapshot: { findFirst: snapshotFindFirst },
    teachingAssignment: { count: teachingCount },
    classTeacherAssignment: { count: classTeacherCount, findFirst: classTeacherFindFirst },
  } as unknown as PrismaService);

  beforeEach(() => {
    findFirst.mockReset();
    teachingCount.mockReset().mockResolvedValue(0);
    classTeacherCount.mockReset().mockResolvedValue(0);
    termFindUnique.mockReset().mockResolvedValue(activeTerm);
    classTeacherFindFirst.mockReset().mockResolvedValue(null);
    enrollmentCount.mockReset().mockResolvedValue(0);
    publicationFindUnique.mockReset().mockResolvedValue(null);
    snapshotFindFirst.mockReset().mockResolvedValue(null);
  });

  describe('assertCanViewClassList', () => {
    const scope = { classId: 'c1', sessionId: 's1' };

    it('lets a teacher with an active assignment or class-teacher role through', async () => {
      teachingCount.mockResolvedValue(1);
      await expect(
        policy.assertCanViewClassList(user(Role.TEACHER, 't1'), scope),
      ).resolves.toBeUndefined();
      expect(teachingCount).toHaveBeenCalledWith({
        where: { classId: 'c1', sessionId: 's1', endedAt: null, teacher: { userId: 't1' } },
      });
      teachingCount.mockResolvedValue(0);
      classTeacherCount.mockResolvedValue(1);
      await expect(
        policy.assertCanViewClassList(user(Role.TEACHER, 't1'), scope),
      ).resolves.toBeUndefined();
    });

    it('is 404 for a teacher with neither, and for every other role', async () => {
      for (const role of [Role.TEACHER, Role.STUDENT, Role.ADMIN, Role.SUPER_ADMIN]) {
        await expect(policy.assertCanViewClassList(user(role), scope)).rejects.toMatchObject({
          status: 404,
        });
      }
    });
  });

  it('Admins and the Super Admin are admins; nobody else is', () => {
    expect(policy.isAdmin(user(Role.ADMIN))).toBe(true);
    expect(policy.isAdmin(user(Role.SUPER_ADMIN))).toBe(true);
    expect(policy.isAdmin(user(Role.TEACHER))).toBe(false);
    expect(policy.isAdmin(user(Role.STUDENT))).toBe(false);
    expect(policy.isSuperAdmin(user(Role.ADMIN))).toBe(false);
  });

  describe('assertCanViewStudent', () => {
    it('lets Admins see any student without a lookup', async () => {
      await expect(
        policy.assertCanViewStudent(user(Role.ADMIN), STUDENT_ID),
      ).resolves.toBeUndefined();
      expect(findFirst).not.toHaveBeenCalled();
    });

    it('lets a student see only themself, matched on their own user ID', async () => {
      findFirst.mockResolvedValueOnce({ id: STUDENT_ID });
      await expect(
        policy.assertCanViewStudent(user(Role.STUDENT, 'me'), STUDENT_ID),
      ).resolves.toBeUndefined();
      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: STUDENT_ID, userId: 'me' } }),
      );

      findFirst.mockResolvedValueOnce(null);
      await expect(
        policy.assertCanViewStudent(user(Role.STUDENT, 'me'), STUDENT_ID),
      ).rejects.toMatchObject({
        status: 404,
      });
    });

    it('gives teachers 404 until BE-2 adds their classes', async () => {
      await expect(
        policy.assertCanViewStudent(user(Role.TEACHER), STUDENT_ID),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  it('scopes student lists: everything for Admins, self for students', () => {
    expect(policy.scopeStudentsForUser(user(Role.ADMIN))).toEqual({});
    expect(policy.scopeStudentsForUser(user(Role.STUDENT, 'me'))).toEqual({ userId: 'me' });
  });

  it('scopes teachers to current-session classes they teach or are class teacher of', () => {
    const mine = { teacher: { userId: 't1' }, endedAt: null, session: { status: 'CURRENT' } };
    expect(policy.scopeStudentsForUser(user(Role.TEACHER, 't1'))).toEqual({
      enrollments: {
        some: {
          session: { status: 'CURRENT' },
          schoolClass: {
            OR: [
              { teachingAssignments: { some: mine } },
              { classTeacherAssignments: { some: mine } },
            ],
          },
        },
      },
    });
  });

  describe('assertCanEditScores (BE-4.2)', () => {
    it("lets a teacher with an active assignment for the term's session edit the active term", async () => {
      teachingCount.mockResolvedValue(1);
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER, 't1'), scoreScope),
      ).resolves.toMatchObject({ id: 't', sessionId: 's1', sessionName: '2026/2027' });
      expect(teachingCount).toHaveBeenCalledWith({
        where: {
          classId: 'c',
          subjectId: 'sub',
          sessionId: 's1',
          endedAt: null,
          teacher: { userId: 't1' },
        },
      });
    });

    it('is 404 without an active assignment (ended, other subject or class), or no term', async () => {
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({
        status: 404,
      });
      teachingCount.mockResolvedValue(1);
      termFindUnique.mockResolvedValue(null);
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({
        status: 404,
      });
    });

    it('is 423 RESULTS_LOCKED for a term that is not active', async () => {
      teachingCount.mockResolvedValue(1);
      termFindUnique.mockResolvedValue({ ...activeTerm, isActive: false });
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({
        status: 423,
        code: 'RESULTS_LOCKED',
      });
    });

    it('is 423 PUBLISHED while published, even in the active term', async () => {
      teachingCount.mockResolvedValue(1);
      publicationFindUnique.mockResolvedValue({ status: 'PUBLISHED', editableUntil: null });
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({
        status: 423,
        details: [{ message: 'PUBLISHED' }],
      });
      expect(publicationFindUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { classId_termId: { classId: 'c', termId: 't' } } }),
      );
    });

    it("opens a closed term during an Admin's edit window, and locks it again after", async () => {
      teachingCount.mockResolvedValue(1);
      termFindUnique.mockResolvedValue({ ...activeTerm, isActive: false });
      publicationFindUnique.mockResolvedValue({
        status: 'UNPUBLISHED',
        editableUntil: new Date(Date.now() + 60_000),
      });
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).resolves.toBeDefined();
      publicationFindUnique.mockResolvedValue({
        status: 'UNPUBLISHED',
        editableUntil: new Date(Date.now() - 60_000),
      });
      await expect(
        policy.assertCanEditScores(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({ status: 423 });
    });

    it('never lets Admins, the Super Admin or students enter scores (404)', async () => {
      teachingCount.mockResolvedValue(1);
      for (const role of [Role.ADMIN, Role.SUPER_ADMIN, Role.STUDENT]) {
        await expect(policy.assertCanEditScores(user(role), scoreScope)).rejects.toMatchObject({
          status: 404,
        });
      }
      expect(teachingCount).not.toHaveBeenCalled();
    });
  });

  describe('assertCanViewScoreSheet (BE-4.2)', () => {
    it('lets Admins read any sheet, and a teacher only their assignment', async () => {
      await expect(
        policy.assertCanViewScoreSheet(user(Role.ADMIN), scoreScope),
      ).resolves.toMatchObject({
        id: 't',
      });
      await expect(
        policy.assertCanViewScoreSheet(user(Role.TEACHER), scoreScope),
      ).rejects.toMatchObject({
        status: 404,
      });
      teachingCount.mockResolvedValue(1);
      await expect(
        policy.assertCanViewScoreSheet(user(Role.TEACHER), scoreScope),
      ).resolves.toBeDefined();
      // A closed term is still readable (it is only locked for editing).
      termFindUnique.mockResolvedValue({ ...activeTerm, isActive: false });
      await expect(
        policy.assertCanViewScoreSheet(user(Role.TEACHER), scoreScope),
      ).resolves.toBeDefined();
      await expect(
        policy.assertCanViewScoreSheet(user(Role.STUDENT), scoreScope),
      ).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  describe('comments (BE-4.3)', () => {
    const scope = { classId: 'c', termId: 't' };

    it("lets the active class teacher of the term's session edit, returning their teacher id", async () => {
      classTeacherFindFirst.mockResolvedValue({ teacherId: 'teacher-9' });
      await expect(
        policy.assertCanEditComments(user(Role.TEACHER, 't1'), scope),
      ).resolves.toMatchObject({
        teacherId: 'teacher-9',
        term: { id: 't' },
      });
      expect(classTeacherFindFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { classId: 'c', sessionId: 's1', endedAt: null, teacher: { userId: 't1' } },
        }),
      );
    });

    it('is 404 for a teacher who only teaches a subject in the class, and for every other role', async () => {
      teachingCount.mockResolvedValue(1);
      for (const role of [Role.TEACHER, Role.ADMIN, Role.SUPER_ADMIN, Role.STUDENT]) {
        await expect(policy.assertCanEditComments(user(role), scope)).rejects.toMatchObject({
          status: 404,
        });
      }
    });

    it('is 423 when the term is not active, or when published', async () => {
      classTeacherFindFirst.mockResolvedValue({ teacherId: 'teacher-9' });
      termFindUnique.mockResolvedValue({ ...activeTerm, isActive: false });
      await expect(policy.assertCanEditComments(user(Role.TEACHER), scope)).rejects.toMatchObject({
        status: 423,
      });
      termFindUnique.mockResolvedValue(activeTerm);
      publicationFindUnique.mockResolvedValue({ status: 'PUBLISHED', editableUntil: null });
      await expect(policy.assertCanEditComments(user(Role.TEACHER), scope)).rejects.toMatchObject({
        status: 423,
      });
    });

    it('lets Admins and the class teacher read comments; others get 404', async () => {
      await expect(policy.assertCanViewComments(user(Role.ADMIN), scope)).resolves.toMatchObject({
        id: 't',
      });
      await expect(policy.assertCanViewComments(user(Role.TEACHER), scope)).rejects.toMatchObject({
        status: 404,
      });
      await expect(policy.assertCanViewComments(user(Role.STUDENT), scope)).rejects.toMatchObject({
        status: 404,
      });
      classTeacherFindFirst.mockResolvedValue({ teacherId: 'teacher-9' });
      await expect(policy.assertCanViewComments(user(Role.TEACHER), scope)).resolves.toBeDefined();
    });
  });

  describe('assertCanViewStudentResults (BE-4.4)', () => {
    const scope = { enrollmentId: 'e1', termId: 't' };

    it('lets Admins see any report card without a lookup', async () => {
      await expect(
        policy.assertCanViewStudentResults(user(Role.ADMIN), scope),
      ).resolves.toBeUndefined();
      await expect(
        policy.assertCanViewStudentResults(user(Role.SUPER_ADMIN), scope),
      ).resolves.toBeUndefined();
      expect(enrollmentCount).not.toHaveBeenCalled();
    });

    it("is 404 for teachers, for another student's enrollment, and while unpublished", async () => {
      await expect(
        policy.assertCanViewStudentResults(user(Role.TEACHER), scope),
      ).rejects.toMatchObject({
        status: 404,
      });
      enrollmentCount.mockResolvedValue(0);
      await expect(
        policy.assertCanViewStudentResults(user(Role.STUDENT, 'me'), scope),
      ).rejects.toMatchObject({
        status: 404,
      });
      expect(enrollmentCount).toHaveBeenCalledWith({
        where: { id: 'e1', student: { userId: 'me' } },
      });
      enrollmentCount.mockResolvedValue(1);
      await expect(
        policy.assertCanViewStudentResults(user(Role.STUDENT, 'me'), scope),
      ).rejects.toMatchObject({
        status: 404,
      });
      // Unpublished after publishing: the old snapshot is not served.
      snapshotFindFirst.mockResolvedValue({
        payload: {},
        version: 1,
        publication: { status: 'UNPUBLISHED', version: 1, publishedAt: new Date() },
      });
      await expect(
        policy.assertCanViewStudentResults(user(Role.STUDENT, 'me'), scope),
      ).rejects.toMatchObject({ status: 404 });
      // Republished without this student (e.g. withdrawn): their v1 snapshot is stale.
      snapshotFindFirst.mockResolvedValue({
        payload: {},
        version: 1,
        publication: { status: 'PUBLISHED', version: 2, publishedAt: new Date() },
      });
      await expect(
        policy.assertCanViewStudentResults(user(Role.STUDENT, 'me'), scope),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('lets a student see their own card while it is published at the current version', async () => {
      enrollmentCount.mockResolvedValue(1);
      snapshotFindFirst.mockResolvedValue({
        payload: {},
        version: 2,
        publication: { status: 'PUBLISHED', version: 2, publishedAt: new Date() },
      });
      await expect(
        policy.assertCanViewStudentResults(user(Role.STUDENT, 'me'), scope),
      ).resolves.toBeUndefined();
      expect(snapshotFindFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { enrollmentId: 'e1', termId: 't' } }),
      );
    });
  });
});
