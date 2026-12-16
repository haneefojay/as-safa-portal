import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type BulkTeachingAssignmentRequest,
  type ClassTeacher,
  type CopyAssignmentsRequest,
  type CopyAssignmentsResponse,
  type CreateTeachingAssignmentRequest,
  ErrorCode,
  type ErrorDetail,
  type HandoverRequest,
  type HandoverResponse,
  type MyAssignments,
  type MyClassTeacher,
  type MyEditWindow,
  type Paginated,
  type SetClassTeacherRequest,
  type SetClassTeacherResponse,
  type TeachingAssignment,
  type TeachingAssignmentItems,
  type TeacherRestoreResponse,
  type TeachingAssignmentListQuery,
  toSkipTake,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { toSessionSummary, toTerm } from '../academic/academic.service';
import { AcademicService } from '../academic/academic.service';
import { actorOf, isUniqueViolation, personName } from '../academic/academic.util';
import { type AuditActor, type AuditEntry, AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { ResultsLookup } from '../results/results-lookup';
import { endClassTeacherRoles, endTeachingAssignments } from './assignment-ending';
import { notWithdrawn } from '../enrollments/not-withdrawn';

const assignmentInclude = {
  teacher: { include: { user: true } },
  schoolClass: true,
  subject: true,
} as const;

type AssignmentRow = Prisma.TeachingAssignmentGetPayload<{ include: typeof assignmentInclude }>;

const classTeacherInclude = { teacher: { include: { user: true } }, schoolClass: true } as const;
type ClassTeacherRow = Prisma.ClassTeacherAssignmentGetPayload<{
  include: typeof classTeacherInclude;
}>;

function toAssignment(row: AssignmentRow): TeachingAssignment {
  return {
    id: row.id,
    teacherId: row.teacherId,
    teacherName: personName(row.teacher),
    teacherNumber: row.teacher.user.loginId,
    classId: row.classId,
    className: row.schoolClass.name,
    subjectId: row.subjectId,
    subjectName: row.subject.name,
    sessionId: row.sessionId,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

function toClassTeacher(row: ClassTeacherRow): ClassTeacher {
  return {
    id: row.id,
    teacherId: row.teacherId,
    teacherName: personName(row.teacher),
    teacherNumber: row.teacher.user.loginId,
    classId: row.classId,
    className: row.schoolClass.name,
    sessionId: row.sessionId,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

function invalid(message: string, path: (string | number)[]): AppException {
  return new AppException(400, ErrorCode.VALIDATION_FAILED, message, [{ path, message }]);
}

const raceConflict = () =>
  new AppException(
    409,
    ErrorCode.CONFLICT,
    'Someone else changed these assignments at the same time. Refresh and try again.',
  );

type RolesNotRestored = TeacherRestoreResponse['notRestored'];

/**
 * Teaching assignments and class teachers (BE-2.3, ADR-0008, Q5, Q22): at most one active
 * teacher per class + subject + session and one active class teacher per class + session.
 * Every change is audited in its transaction.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly audit: AuditService,
    private readonly results: ResultsLookup,
  ) {}

  async list(query: TeachingAssignmentListQuery): Promise<Paginated<TeachingAssignment>> {
    const where: Prisma.TeachingAssignmentWhereInput = {
      sessionId: query.sessionId,
      teacherId: query.teacherId,
      classId: query.classId,
      subjectId: query.subjectId,
      endedAt: query.active === undefined ? undefined : query.active ? null : { not: null },
    };
    const [rows, total] = await Promise.all([
      this.prisma.teachingAssignment.findMany({
        where,
        include: assignmentInclude,
        orderBy: [
          { schoolClass: { sortOrder: 'asc' } },
          { subject: { name: 'asc' } },
          { startedAt: 'desc' },
        ],
        ...toSkipTake(query),
      }),
      this.prisma.teachingAssignment.count({ where }),
    ]);
    return { items: rows.map(toAssignment), page: query.page, pageSize: query.pageSize, total };
  }

  async create(
    auth: AuthContext,
    input: CreateTeachingAssignmentRequest,
  ): Promise<TeachingAssignment> {
    const id = await this.inTx(async (tx) => {
      await this.academic.requireSession(tx, input.sessionId);
      await this.requireActiveTeacher(tx, input.teacherId, ['teacherId']);
      return this.assign(tx, actorOf(auth), input, []);
    });
    return this.getAssignment(id);
  }

  /** All or nothing: any bad item fails the request with an error per item. */
  async bulk(
    auth: AuthContext,
    input: BulkTeachingAssignmentRequest,
  ): Promise<TeachingAssignmentItems> {
    const ids = await this.inTx(async (tx) => {
      await this.academic.requireSession(tx, input.sessionId);
      await this.requireActiveTeacher(tx, input.teacherId, ['teacherId']);
      const created: string[] = [];
      const errors: { status: number; code: ErrorCode; detail: ErrorDetail }[] = [];
      for (const [index, item] of input.items.entries()) {
        try {
          created.push(
            await this.assign(
              tx,
              actorOf(auth),
              {
                ...item,
                teacherId: input.teacherId,
                sessionId: input.sessionId,
                replace: input.replace,
              },
              ['items', index],
            ),
          );
        } catch (error) {
          if (!(error instanceof AppException)) throw error;
          errors.push({
            status: error.getStatus(),
            code: error.code,
            detail: { path: ['items', index], message: error.message },
          });
        }
      }
      if (errors.length > 0) {
        const conflict = errors.find((e) => e.code === ErrorCode.ASSIGNMENT_CONFLICT);
        throw new AppException(
          conflict ? 409 : 400,
          conflict ? ErrorCode.ASSIGNMENT_CONFLICT : ErrorCode.VALIDATION_FAILED,
          errors.length === 1
            ? errors[0]!.detail.message
            : `${errors.length} of the classes could not be assigned. Nothing was saved.`,
          errors.map((e) => e.detail),
        );
      }
      return created;
    });
    const rows = await this.prisma.teachingAssignment.findMany({
      where: { id: { in: ids } },
      include: assignmentInclude,
      orderBy: { schoolClass: { sortOrder: 'asc' } },
    });
    return { items: rows.map(toAssignment) };
  }

  async end(auth: AuthContext, id: string): Promise<TeachingAssignment> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.teachingAssignment.findUnique({ where: { id } });
      if (!row) throw notFound();
      if (row.endedAt)
        throw new AppException(409, ErrorCode.CONFLICT, 'This assignment has already ended.');
      await endTeachingAssignments(
        tx,
        this.audit,
        actorOf(auth),
        { id },
        { reason: 'ended by admin' },
      );
    });
    return this.getAssignment(id);
  }

  /** The active class teacher of a class in a session (current session if none named), or null. */
  async getClassTeacher(
    classId: string,
    sessionId: string | undefined,
  ): Promise<SetClassTeacherResponse> {
    const schoolClass = await this.prisma.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw notFound();
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    const row = await this.prisma.classTeacherAssignment.findFirst({
      where: { classId, sessionId: session.id, endedAt: null },
      include: classTeacherInclude,
    });
    return { classTeacher: row ? toClassTeacher(row) : null };
  }

  async setClassTeacher(
    auth: AuthContext,
    classId: string,
    input: SetClassTeacherRequest,
  ): Promise<SetClassTeacherResponse> {
    const id = await this.inTx(async (tx) => {
      const schoolClass = await tx.schoolClass.findUnique({ where: { id: classId } });
      if (!schoolClass) throw notFound();
      await this.academic.requireSession(tx, input.sessionId);
      const current = await tx.classTeacherAssignment.findFirst({
        where: { classId, sessionId: input.sessionId, endedAt: null },
      });
      if (input.teacherId === null) {
        if (current) {
          await endClassTeacherRoles(
            tx,
            this.audit,
            actorOf(auth),
            { id: current.id },
            { reason: 'removed by admin' },
          );
        }
        return null;
      }
      if (current?.teacherId === input.teacherId) return current.id;
      if (!schoolClass.isActive) throw invalid('This class is deactivated.', ['classId']);
      await this.requireActiveTeacher(tx, input.teacherId, ['teacherId']);
      const now = new Date();
      if (current) {
        await tx.classTeacherAssignment.update({
          where: { id: current.id },
          data: { endedAt: now },
        });
      }
      const created = await tx.classTeacherAssignment.create({
        data: { classId, sessionId: input.sessionId, teacherId: input.teacherId, startedAt: now },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.CLASS_TEACHER_CHANGED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: classId,
        before: { teacherId: current?.teacherId ?? null, sessionId: input.sessionId },
        after: { teacherId: input.teacherId, sessionId: input.sessionId },
      });
      return created.id;
    });
    if (id === null) return { classTeacher: null };
    const row = await this.prisma.classTeacherAssignment.findUniqueOrThrow({
      where: { id },
      include: classTeacherInclude,
    });
    return { classTeacher: toClassTeacher(row) };
  }

  /** Moves every active assignment and class-teacher role in the session to another teacher. */
  async handover(
    auth: AuthContext,
    fromTeacherId: string,
    input: HandoverRequest,
  ): Promise<HandoverResponse> {
    return this.inTx(async (tx) => {
      const from = await tx.teacher.findUnique({ where: { id: fromTeacherId } });
      if (!from) throw notFound();
      if (input.toTeacherId === fromTeacherId) {
        throw invalid('Choose a different teacher to hand over to.', ['toTeacherId']);
      }
      await this.academic.requireSession(tx, input.sessionId);
      await this.requireActiveTeacher(tx, input.toTeacherId, ['toTeacherId']);
      const actor = actorOf(auth);
      const meta = { handover: { fromTeacherId, toTeacherId: input.toTeacherId } };
      const now = new Date();

      const ended = await endTeachingAssignments(
        tx,
        this.audit,
        actor,
        { teacherId: fromTeacherId, sessionId: input.sessionId },
        meta,
        now,
      );
      for (const row of ended) {
        const created = await tx.teachingAssignment.create({
          data: {
            teacherId: input.toTeacherId,
            classId: row.classId,
            subjectId: row.subjectId,
            sessionId: row.sessionId,
            startedAt: now,
          },
        });
        await this.recordCreated(tx, actor, created, meta);
      }

      const roles = await tx.classTeacherAssignment.findMany({
        where: { teacherId: fromTeacherId, sessionId: input.sessionId, endedAt: null },
      });
      for (const role of roles) {
        await tx.classTeacherAssignment.update({ where: { id: role.id }, data: { endedAt: now } });
        await tx.classTeacherAssignment.create({
          data: {
            teacherId: input.toTeacherId,
            classId: role.classId,
            sessionId: role.sessionId,
            startedAt: now,
          },
        });
        await this.audit.record(tx, {
          actor,
          action: AuditAction.CLASS_TEACHER_CHANGED,
          entityType: AuditEntity.SCHOOL_CLASS,
          entityId: role.classId,
          before: { teacherId: fromTeacherId, sessionId: role.sessionId },
          after: { teacherId: input.toTeacherId, sessionId: role.sessionId },
          meta,
        });
      }
      return { teachingAssignments: ended.length, classTeacherRoles: roles.length };
    });
  }

  /** Teacher revoke (BE-1.5): ends every active assignment and class-teacher role. */
  /**
   * BE-7.2 convenience after a rollover: copies the source session's active teaching
   * assignments and class teachers into `toId`. Rows that cannot be copied are skipped and
   * reported: the teacher has left, the class is deactivated, the subject is not yet one of
   * the class's subjects in the new session (copy class subjects first), or the class
   * already has an active teacher for it there.
   */
  async copyFromSession(
    auth: AuthContext,
    toId: string,
    input: CopyAssignmentsRequest,
  ): Promise<CopyAssignmentsResponse> {
    const to = await this.academic.resolveSession(this.prisma, toId);
    return this.inTx(async (tx) => {
      const from = await this.academic.requireSession(tx, input.fromSessionId, 'fromSessionId');
      if (from.id === to.id) {
        throw invalid('Choose a different session to copy from.', ['fromSessionId']);
      }
      const actor = actorOf(auth);
      const meta = { copiedFromSessionId: from.id };
      const skipped: CopyAssignmentsResponse['skipped'] = [];
      const left = (t: { status: string; user: { status: string } }) =>
        t.status !== 'ACTIVE' || t.user.status !== 'ACTIVE';

      const [sourceTeaching, targetTeaching, targetSubjects] = await Promise.all([
        tx.teachingAssignment.findMany({
          where: { sessionId: from.id, endedAt: null },
          include: assignmentInclude,
          orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { subject: { name: 'asc' } }],
        }),
        tx.teachingAssignment.findMany({ where: { sessionId: to.id, endedAt: null } }),
        tx.classSubject.findMany({ where: { sessionId: to.id } }),
      ]);
      const taken = new Set(targetTeaching.map((r) => `${r.classId}:${r.subjectId}`));
      const offered = new Set(targetSubjects.map((r) => `${r.classId}:${r.subjectId}`));
      const teaching = sourceTeaching.filter((row) => {
        const key = `${row.classId}:${row.subjectId}`;
        const reason = left(row.teacher)
          ? 'TEACHER_LEFT'
          : !row.schoolClass.isActive
            ? 'CLASS_INACTIVE'
            : !offered.has(key)
              ? 'SUBJECT_NOT_IN_CLASS'
              : taken.has(key)
                ? 'ALREADY_ASSIGNED'
                : null;
        if (reason) {
          skipped.push({
            kind: 'TEACHING',
            className: row.schoolClass.name,
            subjectName: row.subject.name,
            teacherName: personName(row.teacher),
            reason,
          });
        }
        return reason === null;
      });
      const createdTeaching = await tx.teachingAssignment.createManyAndReturn({
        data: teaching.map((r) => ({
          teacherId: r.teacherId,
          classId: r.classId,
          subjectId: r.subjectId,
          sessionId: to.id,
        })),
      });

      const [sourceClassTeachers, targetClassTeachers] = await Promise.all([
        tx.classTeacherAssignment.findMany({
          where: { sessionId: from.id, endedAt: null },
          include: classTeacherInclude,
          orderBy: { schoolClass: { sortOrder: 'asc' } },
        }),
        tx.classTeacherAssignment.findMany({ where: { sessionId: to.id, endedAt: null } }),
      ]);
      const led = new Set(targetClassTeachers.map((r) => r.classId));
      const classTeachers = sourceClassTeachers.filter((row) => {
        const reason = left(row.teacher)
          ? 'TEACHER_LEFT'
          : !row.schoolClass.isActive
            ? 'CLASS_INACTIVE'
            : led.has(row.classId)
              ? 'ALREADY_ASSIGNED'
              : null;
        if (reason) {
          skipped.push({
            kind: 'CLASS_TEACHER',
            className: row.schoolClass.name,
            subjectName: null,
            teacherName: personName(row.teacher),
            reason,
          });
        }
        return reason === null;
      });
      await tx.classTeacherAssignment.createMany({
        data: classTeachers.map((r) => ({
          teacherId: r.teacherId,
          classId: r.classId,
          sessionId: to.id,
        })),
      });

      const entries: AuditEntry[] = [
        ...createdTeaching.map((row) => ({
          actor,
          action: AuditAction.ASSIGNMENT_CREATED,
          entityType: AuditEntity.TEACHING_ASSIGNMENT,
          entityId: row.id,
          after: {
            teacherId: row.teacherId,
            classId: row.classId,
            subjectId: row.subjectId,
            sessionId: row.sessionId,
          },
          meta,
        })),
        ...classTeachers.map((row) => ({
          actor,
          action: AuditAction.CLASS_TEACHER_CHANGED,
          entityType: AuditEntity.SCHOOL_CLASS,
          entityId: row.classId,
          before: { teacherId: null, sessionId: to.id },
          after: { teacherId: row.teacherId, sessionId: to.id },
          meta,
        })),
      ];
      await this.audit.recordMany(tx, entries);
      return {
        teachingAssignmentsCopied: createdTeaching.length,
        classTeachersCopied: classTeachers.length,
        skipped,
      };
    });
  }

  /**
   * Teacher revoked: ends their active roles, all stamped with the same `endedAt` so a later
   * restore can tell exactly which roles the revoke ended. Returns that time.
   */
  async endAllForTeacher(tx: Tx, actor: AuditActor, teacherId: string): Promise<Date> {
    const meta = { reason: 'teacher revoked' };
    const now = new Date();
    await endTeachingAssignments(tx, this.audit, actor, { teacherId }, meta, now);
    await endClassTeacherRoles(tx, this.audit, actor, { teacherId }, meta, now);
    return now;
  }

  /**
   * Teacher restored after a revoke (possibly by mistake): gives back the current session's
   * teaching assignments and class-teacher roles that the revoke ended (`endedAt` = the revoke's
   * time), as new rows with one audit row each. A role is left out, and reported, when its class
   * is now deactivated, the subject is no longer in the class, or someone else holds it now.
   */
  async restoreForTeacher(
    tx: Tx,
    actor: AuditActor,
    teacherId: string,
    endedAt: Date,
  ): Promise<RolesNotRestored> {
    const session = await this.academic.currentSession(tx);
    if (!session) return [];
    const meta = { reason: 'teacher restored' };
    const notRestored: RolesNotRestored = [];

    const teaching = await tx.teachingAssignment.findMany({
      where: { teacherId, sessionId: session.id, endedAt },
      include: assignmentInclude,
      orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { subject: { name: 'asc' } }],
    });
    for (const row of teaching) {
      const [offered, holder] = await Promise.all([
        tx.classSubject.findUnique({
          where: {
            classId_sessionId_subjectId: {
              classId: row.classId,
              sessionId: row.sessionId,
              subjectId: row.subjectId,
            },
          },
        }),
        tx.teachingAssignment.findFirst({
          where: {
            classId: row.classId,
            subjectId: row.subjectId,
            sessionId: row.sessionId,
            endedAt: null,
          },
          include: { teacher: true },
        }),
      ]);
      const reason = !row.schoolClass.isActive
        ? 'CLASS_INACTIVE'
        : !offered
          ? 'SUBJECT_NOT_IN_CLASS'
          : holder
            ? 'ALREADY_ASSIGNED'
            : null;
      if (reason) {
        notRestored.push({
          kind: 'TEACHING',
          className: row.schoolClass.name,
          subjectName: row.subject.name,
          reason,
          heldBy: holder ? personName(holder.teacher) : null,
        });
        continue;
      }
      const created = await tx.teachingAssignment.create({
        data: {
          teacherId,
          classId: row.classId,
          subjectId: row.subjectId,
          sessionId: row.sessionId,
        },
      });
      await this.recordCreated(tx, actor, created, meta);
    }

    const classTeacher = await tx.classTeacherAssignment.findMany({
      where: { teacherId, sessionId: session.id, endedAt },
      include: classTeacherInclude,
      orderBy: { schoolClass: { sortOrder: 'asc' } },
    });
    for (const row of classTeacher) {
      const holder = await tx.classTeacherAssignment.findFirst({
        where: { classId: row.classId, sessionId: row.sessionId, endedAt: null },
        include: { teacher: true },
      });
      const reason = !row.schoolClass.isActive
        ? 'CLASS_INACTIVE'
        : holder
          ? 'ALREADY_ASSIGNED'
          : null;
      if (reason) {
        notRestored.push({
          kind: 'CLASS_TEACHER',
          className: row.schoolClass.name,
          subjectName: null,
          reason,
          heldBy: holder ? personName(holder.teacher) : null,
        });
        continue;
      }
      await tx.classTeacherAssignment.create({
        data: { classId: row.classId, sessionId: row.sessionId, teacherId },
      });
      await this.audit.record(tx, {
        actor,
        action: AuditAction.CLASS_TEACHER_CHANGED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: row.classId,
        before: { teacherId: null, sessionId: row.sessionId },
        after: { teacherId, sessionId: row.sessionId },
        meta,
      });
    }
    return notRestored;
  }

  // ------------------------------------------------------------------------- teacher's own

  async myAssignments(auth: AuthContext): Promise<MyAssignments> {
    const teacher = await this.prisma.teacher.findUnique({ where: { userId: auth.userId } });
    if (!teacher) throw notFound();
    const [session, activeTerm] = await Promise.all([
      this.academic.currentSession(this.prisma),
      this.prisma.term.findFirst({ where: { isActive: true } }),
    ]);
    const editWindows = await this.myEditWindows(teacher.id);
    if (!session) return { session: null, activeTerm: null, items: [], editWindows };
    const rows = await this.prisma.teachingAssignment.findMany({
      where: { teacherId: teacher.id, sessionId: session.id, endedAt: null },
      include: { schoolClass: true, subject: true },
      orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { subject: { name: 'asc' } }],
    });
    const items = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        classId: row.classId,
        className: row.schoolClass.name,
        classLevel: row.schoolClass.level,
        subjectId: row.subjectId,
        subjectName: row.subject.name,
        studentCount:
          row.schoolClass.level === 'SSS'
            ? await this.prisma.studentSubject.count({
                where: {
                  subjectId: row.subjectId,
                  enrollment: { classId: row.classId, sessionId: session.id, ...notWithdrawn },
                },
              })
            : await this.prisma.enrollment.count({
                where: { classId: row.classId, sessionId: session.id, ...notWithdrawn },
              }),
        completion:
          activeTerm && activeTerm.sessionId === session.id
            ? await this.results.completion(this.prisma, {
                classId: row.classId,
                subjectId: row.subjectId,
                sessionId: session.id,
                termId: activeTerm.id,
                level: row.schoolClass.level,
              })
            : null,
      })),
    );
    return {
      session: toSessionSummary(session),
      activeTerm: activeTerm && activeTerm.sessionId === session.id ? toTerm(activeTerm) : null,
      items,
      editWindows,
    };
  }

  /**
   * Q28: past terms an Admin reopened for corrections, in classes where this teacher still holds
   * a teaching or class-teacher assignment for that term's session. Mirrors the edit checks in
   * PolicyService and `lockState` (published = locked; active terms are not "windows").
   */
  private async myEditWindows(teacherId: string): Promise<MyEditWindow[]> {
    const publications = await this.prisma.resultPublication.findMany({
      where: {
        editableUntil: { gt: new Date() },
        status: { not: 'PUBLISHED' },
        term: { isActive: false },
      },
      include: { schoolClass: true, term: { include: { session: true } } },
      orderBy: [{ editableUntil: 'asc' }, { schoolClass: { sortOrder: 'asc' } }],
    });
    if (publications.length === 0) return [];
    const windows = await Promise.all(
      publications.map(async (publication) => {
        const scope = {
          teacherId,
          classId: publication.classId,
          sessionId: publication.term.sessionId,
          endedAt: null,
        };
        const [teaching, classTeacher] = await Promise.all([
          this.prisma.teachingAssignment.findMany({
            where: scope,
            include: { subject: true },
            orderBy: { subject: { name: 'asc' } },
          }),
          this.prisma.classTeacherAssignment.findFirst({ where: scope }),
        ]);
        if (teaching.length === 0 && !classTeacher) return null;
        return {
          classId: publication.classId,
          className: publication.schoolClass.name,
          term: {
            id: publication.termId,
            name: publication.term.name,
            sessionName: publication.term.session.name,
          },
          // Non-null: filtered by `editableUntil > now` above.
          editableUntil: (publication.editableUntil as Date).toISOString(),
          subjects: teaching.map((row) => ({
            subjectId: row.subjectId,
            subjectName: row.subject.name,
          })),
          isClassTeacher: classTeacher !== null,
        };
      }),
    );
    return windows.filter((window): window is MyEditWindow => window !== null);
  }

  async myClassTeacher(auth: AuthContext): Promise<MyClassTeacher> {
    const teacher = await this.prisma.teacher.findUnique({ where: { userId: auth.userId } });
    if (!teacher) throw notFound();
    const session = await this.academic.currentSession(this.prisma);
    if (!session) return { session: null, items: [] };
    const rows = await this.prisma.classTeacherAssignment.findMany({
      where: { teacherId: teacher.id, sessionId: session.id, endedAt: null },
      include: { schoolClass: true },
      orderBy: { schoolClass: { sortOrder: 'asc' } },
    });
    const items = await Promise.all(
      rows.map(async (row) => ({
        classId: row.classId,
        className: row.schoolClass.name,
        classLevel: row.schoolClass.level,
        studentCount: await this.prisma.enrollment.count({
          where: { classId: row.classId, sessionId: session.id, ...notWithdrawn },
        }),
      })),
    );
    return { session: toSessionSummary(session), items };
  }

  // ------------------------------------------------------------------------------- helpers

  /** Validates and creates one assignment; returns its id (the existing one if unchanged). */
  private async assign(
    tx: Tx,
    actor: AuditActor,
    input: CreateTeachingAssignmentRequest,
    path: (string | number)[],
  ): Promise<string> {
    const { teacherId, classId, subjectId, sessionId } = input;
    const schoolClass = await tx.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw invalid('Unknown class.', [...path, 'classId']);
    if (!schoolClass.isActive)
      throw invalid(`${schoolClass.name} is deactivated.`, [...path, 'classId']);
    const classSubject = await tx.classSubject.findUnique({
      where: { classId_sessionId_subjectId: { classId, sessionId, subjectId } },
      include: { subject: true },
    });
    if (!classSubject) {
      throw invalid(`Add the subject to ${schoolClass.name} for this session first.`, [
        ...path,
        'subjectId',
      ]);
    }
    const label = `${schoolClass.name} ${classSubject.subject.name}`;

    const current = await tx.teachingAssignment.findFirst({
      where: { classId, subjectId, sessionId, endedAt: null },
      include: { teacher: true },
    });
    if (current?.teacherId === teacherId) return current.id;
    if (current) {
      const name = personName(current.teacher);
      if (!input.replace) {
        throw new AppException(
          409,
          ErrorCode.ASSIGNMENT_CONFLICT,
          `${label} is already assigned to ${name}.`,
          [{ path: [...path, 'currentTeacher'], message: name }],
        );
      }
      await endTeachingAssignments(
        tx,
        this.audit,
        actor,
        { id: current.id },
        { reason: 'replaced', replacedByTeacherId: teacherId },
      );
    }
    const created = await tx.teachingAssignment.create({
      data: { teacherId, classId, subjectId, sessionId },
    });
    await this.recordCreated(
      tx,
      actor,
      created,
      current ? { replacedTeacherId: current.teacherId } : undefined,
    );
    return created.id;
  }

  private async recordCreated(
    tx: Tx,
    actor: AuditActor,
    row: { id: string; teacherId: string; classId: string; subjectId: string; sessionId: string },
    meta?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.audit.record(tx, {
      actor,
      action: AuditAction.ASSIGNMENT_CREATED,
      entityType: AuditEntity.TEACHING_ASSIGNMENT,
      entityId: row.id,
      after: {
        teacherId: row.teacherId,
        classId: row.classId,
        subjectId: row.subjectId,
        sessionId: row.sessionId,
      },
      meta,
    });
  }

  private async requireActiveTeacher(tx: Tx, teacherId: string, path: string[]): Promise<void> {
    const teacher = await tx.teacher.findUnique({
      where: { id: teacherId },
      include: { user: true },
    });
    if (!teacher) throw invalid('Unknown teacher.', path);
    if (teacher.status !== 'ACTIVE' || teacher.user.status !== 'ACTIVE') {
      throw invalid(`${personName(teacher)} has left and cannot be assigned.`, path);
    }
  }

  private async getAssignment(id: string): Promise<TeachingAssignment> {
    const row = await this.prisma.teachingAssignment.findUniqueOrThrow({
      where: { id },
      include: assignmentInclude,
    });
    return toAssignment(row);
  }

  /** Runs `fn` in a transaction; a lost race on a partial unique index becomes a 409. */
  private async inTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (error) {
      if (isUniqueViolation(error)) throw raceConflict();
      throw error;
    }
  }
}
