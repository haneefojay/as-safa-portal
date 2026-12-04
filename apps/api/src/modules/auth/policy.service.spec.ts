import { Role } from '@asafa/shared';
import { type PrismaService } from '../../infra/prisma/prisma.service';
import { PolicyService } from './policy.service';

const STUDENT_ID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
const user = (role: Role, userId = 'user-1') => ({ role, userId });

/** ADR-0007 scope rules. BE-2 and BE-4 extend this as the method bodies land. */
describe('PolicyService', () => {
  const findFirst = jest.fn();
  const teachingCount = jest.fn();
  const classTeacherCount = jest.fn();
  const policy = new PolicyService({
    student: { findFirst },
    teachingAssignment: { count: teachingCount },
    classTeacherAssignment: { count: classTeacherCount },
  } as unknown as PrismaService);

  beforeEach(() => {
    findFirst.mockReset();
    teachingCount.mockReset().mockResolvedValue(0);
    classTeacherCount.mockReset().mockResolvedValue(0);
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

  it('fails closed for checks whose bodies arrive in BE-4', async () => {
    const teacher = user(Role.TEACHER);
    await expect(
      policy.assertCanEditScores(teacher, { classId: 'c', subjectId: 's', termId: 't' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      policy.assertCanEditComments(teacher, { classId: 'c', termId: 't' }),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      policy.assertCanViewStudentResults(user(Role.STUDENT), {
        studentId: STUDENT_ID,
        termId: 't',
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      policy.assertCanViewStudentResults(user(Role.ADMIN), { studentId: STUDENT_ID, termId: 't' }),
    ).resolves.toBeUndefined();
    // Admins cannot enter scores (brief §4).
    await expect(
      policy.assertCanEditScores(user(Role.ADMIN), { classId: 'c', subjectId: 's', termId: 't' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
