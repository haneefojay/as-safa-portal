import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type ClassStudentList,
  type CopyPreviousSubjectsRequest,
  type CreateEnrollmentRequest,
  type Enrollment,
  type EnrollmentSubjects,
  ErrorCode,
  type ErrorDetail,
  type GroupWarning,
  type MyClassStudents,
  type OfferedSubject,
  type SetEnrollmentSubjectsRequest,
  type SubjectGroupRule,
  subjectGroupConflicts,
  subjectGroupsWithNone,
  type SubjectMatrix,
  type UpdateEnrollmentRequest,
  type UpdateSubjectMatrixRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { AcademicService } from '../academic/academic.service';
import { actorOf } from '../academic/academic.util';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { notFound, PolicyService } from '../auth/policy.service';
import { loadClassSubjects } from '../classes/class-subjects.service';
import { ResultsLookup } from '../results/results-lookup';
import { notWithdrawn } from './not-withdrawn';

type Db = Tx | PrismaService;

const enrollmentInclude = { session: true, schoolClass: true, department: true } as const;
type EnrollmentRow = Prisma.EnrollmentGetPayload<{ include: typeof enrollmentInclude }>;

export function toEnrollment(row: EnrollmentRow): Enrollment {
  return {
    id: row.id,
    studentId: row.studentId,
    sessionId: row.sessionId,
    sessionName: row.session.name,
    classId: row.classId,
    className: row.schoolClass.name,
    classLevel: row.schoolClass.level,
    departmentId: row.departmentId,
    departmentName: row.department?.name ?? null,
    status: row.status,
  };
}

interface GroupRule {
  id: string;
  name: string;
  subjectIds: string[];
}

interface ClassSubjectContext {
  available: OfferedSubject[];
  groups: GroupRule[];
}

function invalid(message: string, details: ErrorDetail[]): AppException {
  return new AppException(400, ErrorCode.VALIDATION_FAILED, message, details);
}

const derivedForClass = () =>
  new AppException(
    400,
    ErrorCode.SUBJECTS_DERIVED_FOR_CLASS,
    'Students in this class offer every class subject. Change the class subject list instead.',
  );

function warningsFor(chosen: string[], groups: GroupRule[]): GroupWarning[] {
  return subjectGroupsWithNone(chosen, groups).map((group) => ({
    groupId: group.id,
    groupName: group.name,
    message: `No subject chosen from ${group.name}.`,
  }));
}

/**
 * Enrollments and SS subject selection (BE-2.4, ADR-0008). `subjectsOffered` is the one place
 * that answers "which subjects does this student offer": results, score sheets and report
 * cards must use it.
 */
@Injectable()
export class EnrollmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly audit: AuditService,
    private readonly results: ResultsLookup,
    private readonly policy: PolicyService,
  ) {}

  // -------------------------------------------------------------------- subjects offered

  /**
   * Subjects the student offers in report card order. Non-SS: every class subject for the
   * session (derived). SS: the class subjects the student chose.
   */
  async subjectsOffered(enrollmentId: string, db: Db = this.prisma): Promise<OfferedSubject[]> {
    const enrollment = await db.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { schoolClass: true, subjects: true },
    });
    if (!enrollment) throw notFound();
    const available = await this.classContext(db, enrollment.classId, enrollment.sessionId);
    if (enrollment.schoolClass.level !== 'SSS') return available.available;
    const chosen = new Set(enrollment.subjects.map((s) => s.subjectId));
    return available.available.filter((s) => chosen.has(s.subjectId));
  }

  /** `subjectsOffered` for every enrollment of a class in a session (score sheets, BE-4). */
  async subjectsOfferedForClass(
    classId: string,
    sessionId: string,
    db: Db = this.prisma,
  ): Promise<Map<string, OfferedSubject[]>> {
    const schoolClass = await db.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw notFound();
    const [{ available }, enrollments] = await Promise.all([
      this.classContext(db, classId, sessionId),
      db.enrollment.findMany({ where: { classId, sessionId }, include: { subjects: true } }),
    ]);
    const result = new Map<string, OfferedSubject[]>();
    for (const enrollment of enrollments) {
      if (schoolClass.level !== 'SSS') {
        result.set(enrollment.id, available);
      } else {
        const chosen = new Set(enrollment.subjects.map((s) => s.subjectId));
        result.set(
          enrollment.id,
          available.filter((s) => chosen.has(s.subjectId)),
        );
      }
    }
    return result;
  }

  // --------------------------------------------------------------------------- enrollments

  async listClassStudents(
    classId: string,
    sessionId: string | undefined,
  ): Promise<ClassStudentList> {
    const schoolClass = await this.prisma.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw notFound();
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    const rows = await this.prisma.enrollment.findMany({
      where: { classId, sessionId: session.id },
      include: { student: true, department: true, _count: { select: { subjects: true } } },
      orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
    });
    return {
      classId,
      sessionId: session.id,
      items: rows.map((row) => ({
        enrollmentId: row.id,
        studentId: row.studentId,
        studentNumber: row.student.studentNumber,
        admissionNumber: row.student.admissionNumber,
        firstName: row.student.firstName,
        middleName: row.student.middleName,
        lastName: row.student.lastName,
        studentStatus: row.student.status,
        departmentId: row.departmentId,
        departmentName: row.department?.name ?? null,
        subjectCount: schoolClass.level === 'SSS' ? row._count.subjects : null,
      })),
    };
  }

  /**
   * The teacher's read-only class list for the current session (FE-2.5), without withdrawn
   * students. Out of scope → 404.
   */
  async teacherClassList(auth: AuthContext, classId: string): Promise<MyClassStudents> {
    const session = await this.academic.currentSession(this.prisma);
    if (!session) throw notFound();
    await this.policy.assertCanViewClassList(auth, { classId, sessionId: session.id });
    const schoolClass = await this.prisma.schoolClass.findUniqueOrThrow({ where: { id: classId } });
    const rows = await this.prisma.enrollment.findMany({
      where: { classId, sessionId: session.id, ...notWithdrawn },
      select: {
        student: {
          select: {
            id: true,
            admissionNumber: true,
            firstName: true,
            middleName: true,
            lastName: true,
          },
        },
      },
      orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
    });
    return {
      classId,
      className: schoolClass.name,
      sessionId: session.id,
      items: rows.map(({ student }) => ({
        studentId: student.id,
        admissionNumber: student.admissionNumber,
        firstName: student.firstName,
        middleName: student.middleName,
        lastName: student.lastName,
      })),
    };
  }

  async get(id: string): Promise<Enrollment> {
    const row = await this.prisma.enrollment.findUnique({
      where: { id },
      include: enrollmentInclude,
    });
    if (!row) throw notFound();
    return toEnrollment(row);
  }

  async create(auth: AuthContext, input: CreateEnrollmentRequest): Promise<Enrollment> {
    const id = await this.prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({ where: { id: input.studentId } });
      if (!student)
        throw invalid('Unknown student.', [{ path: ['studentId'], message: 'Unknown student.' }]);
      if (student.status !== 'ACTIVE') {
        throw invalid('Only active students can be enrolled.', [
          { path: ['studentId'], message: 'Only active students can be enrolled.' },
        ]);
      }
      await this.academic.requireSession(tx, input.sessionId);
      return this.createInTx(tx, actorOf(auth), input);
    });
    return this.get(id);
  }

  /**
   * Enrolls a student (also used by `POST /students` with the current session). SS classes
   * need a department; other classes take none.
   */
  async createInTx(
    tx: Tx,
    actor: AuditActor,
    input: { studentId: string; sessionId: string; classId: string; departmentId: string | null },
  ): Promise<string> {
    await this.assertClassAndDepartment(tx, input.classId, input.departmentId);
    const existing = await tx.enrollment.findUnique({
      where: { studentId_sessionId: { studentId: input.studentId, sessionId: input.sessionId } },
      include: enrollmentInclude,
    });
    if (existing) {
      throw new AppException(
        409,
        ErrorCode.CONFLICT,
        `This student is already in ${existing.schoolClass.name} for ${existing.session.name}. Change that enrollment instead.`,
      );
    }
    const row = await tx.enrollment.create({ data: input });
    await this.audit.record(tx, {
      actor,
      action: AuditAction.ENROLLMENT_CHANGED,
      entityType: AuditEntity.ENROLLMENT,
      entityId: row.id,
      after: {
        studentId: row.studentId,
        sessionId: row.sessionId,
        classId: row.classId,
        departmentId: row.departmentId,
      },
      meta: { change: 'created' },
    });
    return row.id;
  }

  /**
   * Change class (same session; blocked once results exist) or department. Moving between SS
   * classes keeps only the chosen subjects the new class offers; leaving SS clears them.
   */
  async update(auth: AuthContext, id: string, input: UpdateEnrollmentRequest): Promise<Enrollment> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.enrollment.findUnique({
        where: { id },
        include: { schoolClass: true, subjects: true },
      });
      if (!current) throw notFound();
      const classId = input.classId ?? current.classId;
      const classChanged = classId !== current.classId;
      let departmentId =
        input.departmentId === undefined ? current.departmentId : input.departmentId;

      if (classChanged) {
        if (await this.results.enrollmentHasResults(tx, id)) {
          throw new AppException(
            409,
            ErrorCode.ENROLLMENT_HAS_RESULTS,
            'Scores have been entered for this student in this class, so they cannot move class this session.',
          );
        }
        const target = await tx.schoolClass.findUnique({ where: { id: classId } });
        if (target && target.level !== 'SSS' && input.departmentId === undefined)
          departmentId = null;
      }
      if (!classChanged && departmentId === current.departmentId) return;
      await this.assertClassAndDepartment(tx, classId, departmentId);

      let removedSubjects: string[] = [];
      if (classChanged && current.subjects.length > 0) {
        const keep = new Set(
          (
            await tx.classSubject.findMany({ where: { classId, sessionId: current.sessionId } })
          ).map((r) => r.subjectId),
        );
        const target = await tx.schoolClass.findUniqueOrThrow({ where: { id: classId } });
        removedSubjects = current.subjects
          .filter((s) => target.level !== 'SSS' || !keep.has(s.subjectId))
          .map((s) => s.subjectId);
        if (removedSubjects.length > 0) {
          await tx.studentSubject.deleteMany({
            where: { enrollmentId: id, subjectId: { in: removedSubjects } },
          });
          await this.audit.record(tx, {
            actor: actorOf(auth),
            action: AuditAction.ENROLLMENT_SUBJECTS_CHANGED,
            entityType: AuditEntity.ENROLLMENT,
            entityId: id,
            before: { subjectIds: current.subjects.map((s) => s.subjectId) },
            after: {
              subjectIds: current.subjects
                .map((s) => s.subjectId)
                .filter((s) => !removedSubjects.includes(s)),
            },
            meta: { reason: 'class changed' },
          });
        }
      }
      await tx.enrollment.update({ where: { id }, data: { classId, departmentId } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.ENROLLMENT_CHANGED,
        entityType: AuditEntity.ENROLLMENT,
        entityId: id,
        before: { classId: current.classId, departmentId: current.departmentId },
        after: { classId, departmentId },
        meta: { change: classChanged ? 'class' : 'department' },
      });
    });
    return this.get(id);
  }

  // ----------------------------------------------------------------------- SS subjects

  async getSubjects(id: string): Promise<EnrollmentSubjects> {
    return this.subjectsView(this.prisma, id);
  }

  async setSubjects(
    auth: AuthContext,
    id: string,
    input: SetEnrollmentSubjectsRequest,
  ): Promise<EnrollmentSubjects> {
    await this.prisma.$transaction(async (tx) => {
      const enrollment = await this.requireSsEnrollment(tx, id);
      const context = await this.classContext(tx, enrollment.classId, enrollment.sessionId);
      const problem = this.choiceProblem(context, input.subjectIds);
      if (problem) throw problem.toException(['subjectIds']);
      await this.applyChoice(tx, actorOf(auth), enrollment, input.subjectIds, input.force);
    });
    return this.subjectsView(this.prisma, id);
  }

  /** Copies last session's choices that this class still offers, replacing the current ones. */
  async copyPrevious(
    auth: AuthContext,
    id: string,
    input: CopyPreviousSubjectsRequest,
  ): Promise<EnrollmentSubjects> {
    await this.prisma.$transaction(async (tx) => {
      const enrollment = await this.requireSsEnrollment(tx, id);
      const previous = await tx.enrollment.findFirst({
        where: {
          studentId: enrollment.studentId,
          session: { startDate: { lt: enrollment.session.startDate } },
        },
        orderBy: { session: { startDate: 'desc' } },
        include: { subjects: { include: { subject: true } } },
      });
      if (!previous || previous.subjects.length === 0) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          'This student has no subjects from a previous session.',
        );
      }
      const context = await this.classContext(tx, enrollment.classId, enrollment.sessionId);
      const available = new Set(context.available.map((s) => s.subjectId));
      const subjectIds = previous.subjects
        .filter((s) => available.has(s.subjectId) && s.subject.isActive)
        .map((s) => s.subjectId);
      const problem = this.choiceProblem(context, subjectIds);
      if (problem) throw problem.toException(['subjectIds']);
      await this.applyChoice(tx, actorOf(auth), enrollment, subjectIds, input.force, {
        copiedFromEnrollmentId: previous.id,
      });
    });
    return this.subjectsView(this.prisma, id);
  }

  async getMatrix(classId: string, sessionId: string | undefined): Promise<SubjectMatrix> {
    const schoolClass = await this.prisma.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw notFound();
    if (schoolClass.level !== 'SSS') throw derivedForClass();
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    return this.matrix(this.prisma, classId, session.id);
  }

  /** Validates every row first; any bad row fails the whole request with per-row errors. */
  async updateMatrix(
    auth: AuthContext,
    classId: string,
    input: UpdateSubjectMatrixRequest,
  ): Promise<SubjectMatrix> {
    await this.prisma.$transaction(async (tx) => {
      const schoolClass = await tx.schoolClass.findUnique({ where: { id: classId } });
      if (!schoolClass) throw notFound();
      if (schoolClass.level !== 'SSS') throw derivedForClass();
      await this.academic.requireSession(tx, input.sessionId);
      const context = await this.classContext(tx, classId, input.sessionId);
      const enrollments = await tx.enrollment.findMany({
        where: {
          id: { in: input.rows.map((r) => r.enrollmentId) },
          classId,
          sessionId: input.sessionId,
        },
        include: { subjects: true },
      });
      const byId = new Map(enrollments.map((e) => [e.id, e]));
      const errors: ErrorDetail[] = [];
      for (const [index, row] of input.rows.entries()) {
        if (!byId.has(row.enrollmentId)) {
          errors.push({
            path: ['rows', index, 'enrollmentId'],
            message: 'This student is not in this class for the session.',
          });
          continue;
        }
        const problem = this.choiceProblem(context, row.subjectIds);
        if (problem) errors.push({ path: ['rows', index, 'subjectIds'], message: problem.message });
      }
      if (errors.length > 0) {
        throw invalid(
          errors.length === 1
            ? errors[0]!.message
            : `${errors.length} rows have problems. Nothing was saved.`,
          errors,
        );
      }

      const removedByRow = input.rows.map((row) => {
        const before = byId.get(row.enrollmentId)!.subjects.map((s) => s.subjectId);
        return before.filter((s) => !row.subjectIds.includes(s));
      });
      const withResults: ErrorDetail[] = [];
      for (const [index, row] of input.rows.entries()) {
        const removed = removedByRow[index]!;
        if (removed.length === 0) continue;
        const found = await this.results.subjectsWithResults(tx, {
          classId,
          sessionId: input.sessionId,
          subjectIds: removed,
          enrollmentIds: [row.enrollmentId],
        });
        if (found.length > 0)
          withResults.push({ path: ['rows', index, 'subjectIds'], message: 'Has scores.' });
      }
      if (withResults.length > 0 && !input.force) {
        throw new AppException(
          409,
          ErrorCode.SUBJECT_HAS_RESULTS,
          'Some subjects being removed already have scores. Confirm to remove them anyway.',
          withResults,
        );
      }
      for (const row of input.rows) {
        await this.applyChoice(
          tx,
          actorOf(auth),
          byId.get(row.enrollmentId)!,
          row.subjectIds,
          input.force,
        );
      }
    });
    return this.matrix(this.prisma, classId, input.sessionId);
  }

  // ------------------------------------------------------------------------------- helpers

  private async classContext(
    db: Db,
    classId: string,
    sessionId: string,
  ): Promise<ClassSubjectContext> {
    const [subjects, groups] = await Promise.all([
      loadClassSubjects(db, classId, sessionId),
      db.subjectGroup.findMany({
        where: { classId, sessionId },
        include: { members: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      available: subjects.map((s) => ({
        subjectId: s.subjectId,
        name: s.name,
        code: s.code,
        sortOrder: s.sortOrder,
        groupId: s.groupId,
      })),
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        subjectIds: g.members.map((m) => m.subjectId),
      })),
    };
  }

  /** Not in the class list → 400; two from one group → 409 SUBJECT_GROUP_CONFLICT. */
  private choiceProblem(
    context: ClassSubjectContext,
    subjectIds: string[],
  ): { message: string; toException: (path: (string | number)[]) => AppException } | null {
    const available = new Set(context.available.map((s) => s.subjectId));
    const unknown = subjectIds.findIndex((id) => !available.has(id));
    if (unknown >= 0) {
      const message = 'This subject is not offered in the class this session.';
      return {
        message,
        toException: (path) => invalid(message, [{ path: [...path, unknown], message }]),
      };
    }
    const conflicts = subjectGroupConflicts(subjectIds, context.groups);
    if (conflicts.length > 0) {
      const names = (group: SubjectGroupRule) =>
        context.available.filter((s) => group.subjectIds.includes(s.subjectId)).map((s) => s.name);
      const message = conflicts.map((g) => `Choose only one of ${names(g).join(', ')}.`).join(' ');
      return {
        message,
        toException: (path) =>
          new AppException(409, ErrorCode.SUBJECT_GROUP_CONFLICT, message, [{ path, message }]),
      };
    }
    return null;
  }

  private async applyChoice(
    tx: Tx,
    actor: AuditActor,
    enrollment: {
      id: string;
      classId: string;
      sessionId: string;
      subjects: { subjectId: string }[];
    },
    subjectIds: string[],
    force: boolean,
    meta?: Prisma.InputJsonValue,
  ): Promise<void> {
    const before = enrollment.subjects.map((s) => s.subjectId);
    const removed = before.filter((s) => !subjectIds.includes(s));
    const added = subjectIds.filter((s) => !before.includes(s));
    if (removed.length === 0 && added.length === 0) return;
    if (removed.length > 0) {
      const scope = {
        classId: enrollment.classId,
        sessionId: enrollment.sessionId,
        subjectIds: removed,
        enrollmentIds: [enrollment.id],
      };
      const withResults = await this.results.subjectsWithResults(tx, scope);
      if (withResults.length > 0) {
        if (!force) {
          throw new AppException(
            409,
            ErrorCode.SUBJECT_HAS_RESULTS,
            'A subject being removed already has scores. Confirm to remove it anyway.',
            withResults.map((id) => ({ path: ['subjectIds', id], message: 'Has scores.' })),
          );
        }
        await this.results.softDeleteForSubjects(tx, actor, { ...scope, subjectIds: withResults });
      }
      await tx.studentSubject.deleteMany({
        where: { enrollmentId: enrollment.id, subjectId: { in: removed } },
      });
    }
    if (added.length > 0) {
      await tx.studentSubject.createMany({
        data: added.map((subjectId) => ({ enrollmentId: enrollment.id, subjectId })),
      });
    }
    await this.audit.record(tx, {
      actor,
      action: AuditAction.ENROLLMENT_SUBJECTS_CHANGED,
      entityType: AuditEntity.ENROLLMENT,
      entityId: enrollment.id,
      before: { subjectIds: before },
      after: { subjectIds },
      meta: meta ?? (force && removed.length > 0 ? { forced: true } : undefined),
    });
  }

  private async requireSsEnrollment(tx: Tx, id: string) {
    const enrollment = await tx.enrollment.findUnique({
      where: { id },
      include: { schoolClass: true, session: true, subjects: true },
    });
    if (!enrollment) throw notFound();
    if (enrollment.schoolClass.level !== 'SSS') throw derivedForClass();
    return enrollment;
  }

  private async subjectsView(db: Db, id: string): Promise<EnrollmentSubjects> {
    const enrollment = await db.enrollment.findUnique({
      where: { id },
      include: { schoolClass: true, subjects: true },
    });
    if (!enrollment) throw notFound();
    const context = await this.classContext(db, enrollment.classId, enrollment.sessionId);
    const derived = enrollment.schoolClass.level !== 'SSS';
    const chosen = new Set(enrollment.subjects.map((s) => s.subjectId));
    const offered = derived
      ? context.available
      : context.available.filter((s) => chosen.has(s.subjectId));
    return {
      enrollmentId: id,
      classLevel: enrollment.schoolClass.level,
      derived,
      offered,
      available: context.available,
      groups: derived ? [] : context.groups,
      warnings: derived ? [] : warningsFor([...chosen], context.groups),
    };
  }

  private async matrix(db: Db, classId: string, sessionId: string): Promise<SubjectMatrix> {
    const [context, enrollments] = await Promise.all([
      this.classContext(db, classId, sessionId),
      db.enrollment.findMany({
        where: { classId, sessionId, ...notWithdrawn },
        include: { student: true, department: true, subjects: true },
        orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
      }),
    ]);
    const order = new Map(context.available.map((s, i) => [s.subjectId, i]));
    const byOrder = (a: string, b: string) => (order.get(a) ?? 0) - (order.get(b) ?? 0);
    const previous = await this.previousChoices(
      db,
      enrollments.map((e) => e.studentId),
      sessionId,
    );
    return {
      classId,
      sessionId,
      subjects: context.available,
      groups: context.groups,
      rows: enrollments.map((e) => {
        const subjectIds = e.subjects.map((s) => s.subjectId).sort(byOrder);
        return {
          enrollmentId: e.id,
          studentId: e.studentId,
          admissionNumber: e.student.admissionNumber,
          firstName: e.student.firstName,
          middleName: e.student.middleName,
          lastName: e.student.lastName,
          departmentName: e.department?.name ?? null,
          subjectIds,
          previousSubjectIds: (previous.get(e.studentId) ?? [])
            .filter((id) => order.has(id))
            .sort(byOrder),
          warnings: warningsFor(subjectIds, context.groups),
        };
      }),
    };
  }

  /**
   * Each student's subjects from their latest enrollment before this session, active subjects
   * only. The matrix offers them as "Copy previous session" (FE-2.3); the caller keeps only the
   * ones this class still offers, as `copyPrevious` does.
   */
  private async previousChoices(
    db: Db,
    studentIds: string[],
    sessionId: string,
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (studentIds.length === 0) return result;
    const session = await db.academicSession.findUniqueOrThrow({ where: { id: sessionId } });
    const earlier = await db.enrollment.findMany({
      where: { studentId: { in: studentIds }, session: { startDate: { lt: session.startDate } } },
      orderBy: { session: { startDate: 'desc' } },
      include: { subjects: { include: { subject: true } } },
    });
    for (const enrollment of earlier) {
      if (result.has(enrollment.studentId)) continue;
      result.set(
        enrollment.studentId,
        enrollment.subjects.filter((s) => s.subject.isActive).map((s) => s.subjectId),
      );
    }
    return result;
  }

  private async assertClassAndDepartment(
    tx: Tx,
    classId: string,
    departmentId: string | null,
  ): Promise<void> {
    const schoolClass = await tx.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass)
      throw invalid('Unknown class.', [{ path: ['classId'], message: 'Unknown class.' }]);
    if (!schoolClass.isActive) {
      const message = `${schoolClass.name} is deactivated.`;
      throw invalid(message, [{ path: ['classId'], message }]);
    }
    if (schoolClass.level === 'SSS') {
      if (!departmentId) {
        const message = 'Choose a department for an SS class.';
        throw invalid(message, [{ path: ['departmentId'], message }]);
      }
      const department = await tx.department.findUnique({ where: { id: departmentId } });
      if (!department)
        throw invalid('Unknown department.', [
          { path: ['departmentId'], message: 'Unknown department.' },
        ]);
    } else if (departmentId) {
      const message = 'Departments are only for SS classes.';
      throw invalid(message, [{ path: ['departmentId'], message }]);
    }
  }
}
