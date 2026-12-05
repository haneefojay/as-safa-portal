import { Injectable } from '@nestjs/common';
import { ADMIN_ROLES, ErrorCode, Role } from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import {
  loadCurrentSnapshot,
  loadPublication,
  loadTerm,
  lockState,
  resultsLocked,
  type TermScope,
} from '../results/results-scope';

type Db = PrismaService | Tx;

type PolicyUser = Pick<AuthContext, 'userId' | 'role'>;

/** Out-of-scope specific resources are reported as not found (ADR-0007). */
export function notFound(): AppException {
  return new AppException(404, ErrorCode.NOT_FOUND, 'Not found.');
}

/**
 * Scope checks (ADR-0007, layer 2). Every scope rule lives here so it can be tested in one
 * place. Methods that need the academic structure deny everything until BE-2 and BE-4 fill
 * them in: failing closed is the safe default.
 */
@Injectable()
export class PolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Super Admin has every Admin permission (brief §4). */
  isAdmin(user: PolicyUser): boolean {
    return ADMIN_ROLES.includes(user.role);
  }

  isSuperAdmin(user: PolicyUser): boolean {
    return user.role === Role.SUPER_ADMIN;
  }

  /**
   * Q11 (Haneef, 5 Dec 2026): only the Super Admin sends announcements, and so only they retry
   * announcement texts. Admins still see the history and the SMS log.
   */
  assertCanSendAnnouncements(user: PolicyUser): void {
    if (!this.isSuperAdmin(user)) {
      throw new AppException(
        403,
        ErrorCode.FORBIDDEN,
        'Only the Super Admin can send announcements.',
      );
    }
  }

  /** Admins, or the student themself (e.g. the student's own photo). */
  async assertCanViewStudent(user: PolicyUser, studentId: string): Promise<void> {
    if (this.isAdmin(user)) return;
    if (user.role === Role.STUDENT) {
      const own = await this.prisma.student.findFirst({
        where: { id: studentId, userId: user.userId },
        select: { id: true },
      });
      if (own) return;
    }
    throw notFound();
  }

  /**
   * Prisma `where` for students this user may list. Teachers: students enrolled this session
   * in a class where they have an active teaching assignment or are the class teacher
   * (BE-2.3). Callers must still return only the fields needed for score entry (ADR-0007).
   */
  scopeStudentsForUser(user: PolicyUser): Prisma.StudentWhereInput {
    if (this.isAdmin(user)) return {};
    if (user.role === Role.STUDENT) return { userId: user.userId };
    if (user.role === Role.TEACHER) {
      const mine = {
        teacher: { userId: user.userId },
        endedAt: null,
        session: { status: 'CURRENT' as const },
      };
      return {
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
      };
    }
    return { id: { in: [] } };
  }

  /**
   * A teacher may read a class list (names and Admission Numbers) only for a class where they
   * have an active teaching assignment or are the active class teacher in that session.
   */
  async assertCanViewClassList(
    user: PolicyUser,
    scope: { classId: string; sessionId: string },
  ): Promise<void> {
    if (user.role === Role.TEACHER) {
      const mine = {
        classId: scope.classId,
        sessionId: scope.sessionId,
        endedAt: null,
        teacher: { userId: user.userId },
      };
      const [teaches, classTeacher] = await Promise.all([
        this.prisma.teachingAssignment.count({ where: mine }),
        this.prisma.classTeacherAssignment.count({ where: mine }),
      ]);
      if (teaches + classTeacher > 0) return;
    }
    throw notFound();
  }

  /**
   * Score sheet read (BE-4.2): Admins any sheet; a teacher only with an active assignment for
   * (class, subject, the term's session). Returns the term. Anything else → 404.
   */
  async assertCanViewScoreSheet(
    user: PolicyUser,
    scope: { classId: string; subjectId: string; termId: string },
    db: Db = this.prisma,
  ): Promise<TermScope> {
    const term = await loadTerm(db, scope.termId);
    if (this.isAdmin(user)) return term;
    if (user.role === Role.TEACHER && (await this.hasActiveAssignment(user, scope, term, db))) {
      return term;
    }
    throw notFound();
  }

  /**
   * BE-4.2 (ADR-0007): a TEACHER with an active assignment for (class, subject, the term's
   * session) → else 404; the results must be unlocked (active term, not published) → else
   * 423 RESULTS_LOCKED. Admins never pass (they cannot enter scores, brief §4). Call inside
   * the save transaction, after `lockClassTerm(…, 'shared')`.
   */
  async assertCanEditScores(
    user: PolicyUser,
    scope: { classId: string; subjectId: string; termId: string },
    db: Db = this.prisma,
  ): Promise<TermScope> {
    if (user.role !== Role.TEACHER) throw notFound();
    const term = await loadTerm(db, scope.termId);
    if (!(await this.hasActiveAssignment(user, scope, term, db))) throw notFound();
    const lock = lockState(term, await loadPublication(db, scope));
    if (lock.locked && lock.reason) throw resultsLocked(lock.reason);
    return term;
  }

  private async hasActiveAssignment(
    user: PolicyUser,
    scope: { classId: string; subjectId: string },
    term: TermScope,
    db: Db,
  ): Promise<boolean> {
    const count = await db.teachingAssignment.count({
      where: {
        classId: scope.classId,
        subjectId: scope.subjectId,
        sessionId: term.sessionId,
        endedAt: null,
        teacher: { userId: user.userId },
      },
    });
    return count > 0;
  }

  /** Comments read (BE-4.3): Admins, or the active class teacher for the term's session. */
  async assertCanViewComments(
    user: PolicyUser,
    scope: { classId: string; termId: string },
    db: Db = this.prisma,
  ): Promise<TermScope> {
    const term = await loadTerm(db, scope.termId);
    if (this.isAdmin(user)) return term;
    if (
      user.role === Role.TEACHER &&
      (await this.activeClassTeacher(user, scope.classId, term, db))
    ) {
      return term;
    }
    throw notFound();
  }

  /**
   * BE-4.3 (ADR-0007): the active class teacher of the class for the term's session → else
   * 404 (a subject teacher of the class is not enough); unlocked → else 423. Returns the term
   * and the teacher's id. Call inside the save transaction after `lockClassTerm`.
   */
  async assertCanEditComments(
    user: PolicyUser,
    scope: { classId: string; termId: string },
    db: Db = this.prisma,
  ): Promise<{ term: TermScope; teacherId: string }> {
    if (user.role !== Role.TEACHER) throw notFound();
    const term = await loadTerm(db, scope.termId);
    const teacherId = await this.activeClassTeacher(user, scope.classId, term, db);
    if (!teacherId) throw notFound();
    const lock = lockState(term, await loadPublication(db, scope));
    if (lock.locked && lock.reason) throw resultsLocked(lock.reason);
    return { term, teacherId };
  }

  private async activeClassTeacher(
    user: PolicyUser,
    classId: string,
    term: TermScope,
    db: Db,
  ): Promise<string | null> {
    const row = await db.classTeacherAssignment.findFirst({
      where: {
        classId,
        sessionId: term.sessionId,
        endedAt: null,
        teacher: { userId: user.userId },
      },
      select: { teacherId: true },
    });
    return row?.teacherId ?? null;
  }

  /**
   * Report card read (ADR-0007): Admins any enrollment, any status. A student only their own
   * enrollment, and only while the class and term are published; everything else → 404.
   */
  async assertCanViewStudentResults(
    user: PolicyUser,
    scope: { enrollmentId: string; termId: string },
  ): Promise<void> {
    if (this.isAdmin(user)) return;
    if (user.role === Role.STUDENT) {
      const own = await this.prisma.enrollment.count({
        where: { id: scope.enrollmentId, student: { userId: user.userId } },
      });
      if (own > 0 && (await loadCurrentSnapshot(this.prisma, scope))) return;
    }
    throw notFound();
  }
}
