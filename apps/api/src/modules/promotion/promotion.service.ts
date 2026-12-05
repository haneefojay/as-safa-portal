import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  type ErrorDetail,
  type MarkAllPromotedRequest,
  type PromotionClass,
  type PromotionDecisionInput,
  type PromotionOutcome,
  type PromotionStudent,
  type PromotionSummary,
  type SavePromotionDecisionsRequest,
  type SavePromotionDecisionsResponse,
  suggestNextClass,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { AcademicService } from '../academic/academic.service';
import { actorOf } from '../academic/academic.util';
import { type AuditActor, type AuditEntry, AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { computeClassResults } from '../results/class-results';
import { loadClassResults, loadClassRoster } from '../results/results-scope';

/**
 * Enrollments the promotion screens show: those of active students, plus any that already
 * have a decision (so applied decisions stay visible after the rollover, and a student
 * withdrawn after their decision still shows up to be corrected).
 */
export const inPromotionScope = {
  OR: [{ student: { status: 'ACTIVE' as const } }, { promotion: { isNot: null } }],
} satisfies Prisma.EnrollmentWhereInput;

function invalid(message: string, details: ErrorDetail[]): AppException {
  return new AppException(400, ErrorCode.VALIDATION_FAILED, message, details);
}

interface DecisionRow {
  enrollmentId: string;
  outcome: PromotionOutcome;
  nextClassId: string | null;
}

/**
 * BE-7.1: the school's end-of-session decision per student (brief §5.9). The platform applies
 * no rule: the third term average and the suggested class are for reference only.
 */
@Injectable()
export class PromotionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly audit: AuditService,
  ) {}

  /** Decided/total per class with students in the session (FE-7.1 class list). */
  async summary(sessionId: string): Promise<PromotionSummary> {
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    const rows = await this.prisma.enrollment.findMany({
      where: { sessionId: session.id, ...inPromotionScope },
      select: {
        schoolClass: { select: { id: true, name: true, level: true, sortOrder: true } },
        promotion: { select: { appliedAt: true } },
      },
    });
    const byClass = new Map<string, PromotionSummary['classes'][number] & { sortOrder: number }>();
    for (const row of rows) {
      const c = row.schoolClass;
      const entry = byClass.get(c.id) ?? {
        classId: c.id,
        className: c.name,
        classLevel: c.level,
        sortOrder: c.sortOrder,
        total: 0,
        decided: 0,
        applied: 0,
      };
      entry.total += 1;
      if (row.promotion) entry.decided += 1;
      if (row.promotion?.appliedAt) entry.applied += 1;
      byClass.set(c.id, entry);
    }
    const classes = [...byClass.values()]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.className.localeCompare(b.className))
      .map(({ sortOrder: _sortOrder, ...rest }) => rest);
    return { sessionId: session.id, sessionName: session.name, classes };
  }

  /** Students of the class with their decision, the suggestion and the third term average. */
  async getClass(sessionId: string, classId: string): Promise<PromotionClass> {
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    const schoolClass = await this.prisma.schoolClass.findUnique({ where: { id: classId } });
    if (!schoolClass) throw notFound();
    const [enrollments, classes, averages] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { sessionId: session.id, classId, ...inPromotionScope },
        include: {
          student: true,
          department: true,
          promotion: { include: { nextClass: true } },
        },
        orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
      }),
      this.prisma.schoolClass.findMany(),
      this.thirdTermAverages(session.id, classId),
    ]);
    const suggestion = suggestNextClass(schoolClass, classes);
    const nextClassName =
      suggestion.nextClassId === null
        ? null
        : (classes.find((c) => c.id === suggestion.nextClassId)?.name ?? null);
    const students = enrollments.map((row): PromotionStudent => ({
      enrollmentId: row.id,
      studentId: row.studentId,
      studentNumber: row.student.studentNumber,
      admissionNumber: row.student.admissionNumber,
      firstName: row.student.firstName,
      middleName: row.student.middleName,
      lastName: row.student.lastName,
      departmentId: row.departmentId,
      departmentName: row.department?.name ?? null,
      thirdTermAverage: averages.get(row.id) ?? null,
      suggestion: { ...suggestion, nextClassName },
      decision: row.promotion
        ? {
            outcome: row.promotion.outcome,
            nextClassId: row.promotion.nextClassId,
            nextClassName: row.promotion.nextClass?.name ?? null,
            decidedAt: row.promotion.updatedAt.toISOString(),
            appliedAt: row.promotion.appliedAt?.toISOString() ?? null,
          }
        : null,
    }));
    return {
      sessionId: session.id,
      sessionName: session.name,
      classId,
      className: schoolClass.name,
      classLevel: schoolClass.level,
      total: students.length,
      decided: students.filter((s) => s.decision).length,
      applied: students.filter((s) => s.decision?.appliedAt).length,
      students,
    };
  }

  /** Bulk upsert, all or nothing; an applied decision cannot change (409). */
  async save(
    auth: AuthContext,
    sessionId: string,
    input: SavePromotionDecisionsRequest,
  ): Promise<SavePromotionDecisionsResponse> {
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    return this.prisma.$transaction(async (tx) => {
      const ids = input.decisions.map((d) => d.enrollmentId);
      const enrollments = new Map(
        (
          await tx.enrollment.findMany({
            where: { id: { in: ids } },
            include: { student: true, promotion: true },
          })
        ).map((e) => [e.id, e]),
      );
      const details: ErrorDetail[] = [];
      const applied: ErrorDetail[] = [];
      input.decisions.forEach((decision, index) => {
        const enrollment = enrollments.get(decision.enrollmentId);
        const path = ['decisions', index, 'enrollmentId'];
        if (!enrollment || enrollment.sessionId !== session.id) {
          details.push({ path, message: 'This student is not enrolled in this session.' });
        } else if (enrollment.promotion?.appliedAt) {
          applied.push({ path, message: 'Already applied by the rollover.' });
        } else if (
          enrollment.student.status !== 'ACTIVE' &&
          !(decision.outcome === 'WITHDRAWN' && enrollment.student.status === 'WITHDRAWN')
        ) {
          details.push({
            path,
            message: 'This student is no longer active. Record Withdrawn, or reactivate them.',
          });
        }
      });
      details.push(...(await this.nextClassProblems(tx, input.decisions)));
      if (details.length > 0) throw invalid('Some decisions could not be saved.', details);
      if (applied.length > 0) {
        throw new AppException(
          409,
          ErrorCode.PROMOTION_APPLIED,
          'The rollover has already applied some of these decisions, so they cannot change.',
          applied,
        );
      }
      const rows = input.decisions.map((d) => ({
        enrollmentId: d.enrollmentId,
        outcome: d.outcome,
        nextClassId:
          d.outcome === 'REPEATED' && d.nextClassId === null
            ? enrollments.get(d.enrollmentId)!.classId
            : d.nextClassId,
      }));
      return this.upsert(tx, actorOf(auth), session.id, rows);
    });
  }

  /** Every unapplied student of the class → PROMOTED to `nextClassId`; applied ones stay. */
  async markAll(
    auth: AuthContext,
    sessionId: string,
    input: MarkAllPromotedRequest,
  ): Promise<PromotionClass> {
    const session = await this.academic.resolveSession(this.prisma, sessionId);
    await this.prisma.$transaction(async (tx) => {
      const schoolClass = await tx.schoolClass.findUnique({ where: { id: input.classId } });
      if (!schoolClass) {
        throw invalid('Unknown class.', [{ path: ['classId'], message: 'Unknown class.' }]);
      }
      const problems = await this.nextClassProblems(tx, [input], ['nextClassId']);
      if (problems.length > 0) throw invalid(problems[0]!.message, problems);
      const enrollments = await tx.enrollment.findMany({
        where: {
          sessionId: session.id,
          classId: input.classId,
          student: { status: 'ACTIVE' },
          OR: [{ promotion: null }, { promotion: { appliedAt: null } }],
        },
        select: { id: true },
      });
      await this.upsert(
        tx,
        actorOf(auth),
        session.id,
        enrollments.map((e) => ({
          enrollmentId: e.id,
          outcome: 'PROMOTED' as const,
          nextClassId: input.nextClassId,
        })),
        { markAll: true },
      );
    });
    return this.getClass(session.id, input.classId);
  }

  /** The next class must exist and be active. */
  private async nextClassProblems(
    tx: Tx,
    decisions: readonly Pick<PromotionDecisionInput, 'nextClassId'>[],
    path?: (string | number)[],
  ): Promise<ErrorDetail[]> {
    const ids = [...new Set(decisions.flatMap((d) => (d.nextClassId ? [d.nextClassId] : [])))];
    const classes = new Map(
      (await tx.schoolClass.findMany({ where: { id: { in: ids } } })).map((c) => [c.id, c]),
    );
    const details: ErrorDetail[] = [];
    decisions.forEach((decision, index) => {
      if (!decision.nextClassId) return;
      const target = classes.get(decision.nextClassId);
      const at = path ?? ['decisions', index, 'nextClassId'];
      if (!target) details.push({ path: at, message: 'Unknown class.' });
      else if (!target.isActive)
        details.push({ path: at, message: `${target.name} is deactivated.` });
    });
    return details;
  }

  private async upsert(
    tx: Tx,
    actor: AuditActor,
    sessionId: string,
    rows: readonly DecisionRow[],
    meta: Record<string, boolean> = {},
  ): Promise<SavePromotionDecisionsResponse> {
    const existing = new Map(
      (
        await tx.promotionDecision.findMany({
          where: { enrollmentId: { in: rows.map((r) => r.enrollmentId) } },
        })
      ).map((d) => [d.enrollmentId, d]),
    );
    const entries: AuditEntry[] = [];
    let saved = 0;
    for (const row of rows) {
      const before = existing.get(row.enrollmentId);
      if (before && before.outcome === row.outcome && before.nextClassId === row.nextClassId) {
        continue;
      }
      const decision = await tx.promotionDecision.upsert({
        where: { enrollmentId: row.enrollmentId },
        create: { ...row, decidedById: actor.userId },
        update: { outcome: row.outcome, nextClassId: row.nextClassId, decidedById: actor.userId },
      });
      saved += 1;
      entries.push({
        actor,
        action: AuditAction.PROMOTION_RECORDED,
        entityType: AuditEntity.PROMOTION_DECISION,
        entityId: decision.id,
        before: before ? { outcome: before.outcome, nextClassId: before.nextClassId } : undefined,
        after: { outcome: row.outcome, nextClassId: row.nextClassId },
        meta: { enrollmentId: row.enrollmentId, sessionId, ...meta },
      });
    }
    await this.audit.recordMany(tx, entries);
    return { saved, unchanged: rows.length - saved };
  }

  /** Enrollment → third term average (mean of complete totals), for reference only. */
  private async thirdTermAverages(
    sessionId: string,
    classId: string,
  ): Promise<Map<string, number | null>> {
    const term = await this.prisma.term.findUnique({
      where: { sessionId_number: { sessionId, number: 3 } },
    });
    if (!term) return new Map();
    const roster = await loadClassRoster(this.prisma, classId, sessionId);
    const results = await loadClassResults(this.prisma, roster, term.id);
    if (results.length === 0) return new Map();
    const computed = computeClassResults(roster, results, []);
    return new Map([...computed.students].map(([id, s]) => [id, s.average]));
  }
}
