import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  type ErrorDetail,
  isSubjectSelectionLevel,
  outcomeHasNextClass,
  type PromotionOutcome,
  type RolloverConflict,
  type RolloverPreview,
  type RolloverRequest,
  type RolloverResult,
  type RolloverStudent,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type ClassLevel } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { IdempotencyService } from '../../infra/idempotency/idempotency.service';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AcademicService } from '../academic/academic.service';
import { actorOf, personName } from '../academic/academic.util';
import { type AuditActor, type AuditEntry, AuditService } from '../audit/audit.service';
import { UserAccountsService } from '../users/user-accounts.service';
import { inPromotionScope } from './promotion.service';

/** One class per transaction; a class is at most a few hundred rows. */
const CLASS_TX_TIMEOUT_MS = 30_000;

type SessionRow = { id: string; name: string; startDate: Date };

/** What the rollover does with one decision that is not yet applied. */
type Action = 'CREATE' | 'ALREADY_ENROLLED' | 'GRADUATE' | 'WITHDRAW';

interface PlanItem {
  decisionId: string;
  enrollmentId: string;
  studentId: string;
  userId: string;
  studentStatus: 'ACTIVE' | 'GRADUATED' | 'WITHDRAWN';
  outcome: PromotionOutcome;
  action: Action;
  sourceClassId: string;
  sourceLevel: ClassLevel;
  departmentId: string | null;
  nextClassId: string | null;
  nextClassName: string | null;
  nextLevel: ClassLevel | null;
}

interface Plan {
  from: SessionRow;
  to: SessionRow;
  total: number;
  decided: number;
  alreadyApplied: number;
  pending: PlanItem[];
  missing: RolloverStudent[];
  conflicts: RolloverConflict[];
}

/** Non-SS → SS: no department to copy; the Admin sets it after (Haneef, 5 Dec 2026). */
const needsDepartment = (item: PlanItem) =>
  item.action === 'CREATE' &&
  item.nextLevel !== null &&
  isSubjectSelectionLevel(item.nextLevel) &&
  !isSubjectSelectionLevel(item.sourceLevel);

/** The department carries over only from an SS class to an SS class. */
const targetDepartment = (item: PlanItem): string | null =>
  item.nextLevel !== null &&
  isSubjectSelectionLevel(item.nextLevel) &&
  isSubjectSelectionLevel(item.sourceLevel)
    ? item.departmentId
    : null;

/**
 * BE-7.2: applies the recorded decisions to the next session (ADR-0008). History stays as it
 * was: source enrollments are marked COMPLETED, never moved, so past results and report cards
 * keep their class. SS subjects, teaching assignments and class teachers are not copied.
 */
@Injectable()
export class RolloverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
    private readonly audit: AuditService,
    private readonly accounts: UserAccountsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async preview(fromId: string, toSessionId: string): Promise<RolloverPreview> {
    const plan = await this.plan(fromId, toSessionId);
    const nextClasses = new Map<string, RolloverPreview['nextClasses'][number]>();
    for (const item of plan.pending) {
      if (!item.nextClassId) continue;
      const entry = nextClasses.get(item.nextClassId) ?? {
        classId: item.nextClassId,
        className: item.nextClassName ?? '',
        promoted: 0,
        repeated: 0,
        total: 0,
      };
      if (item.outcome === 'PROMOTED') entry.promoted += 1;
      if (item.outcome === 'REPEATED') entry.repeated += 1;
      entry.total += 1;
      nextClasses.set(item.nextClassId, entry);
    }
    return {
      fromSessionId: plan.from.id,
      fromSessionName: plan.from.name,
      toSessionId: plan.to.id,
      toSessionName: plan.to.name,
      total: plan.total,
      decided: plan.decided,
      alreadyApplied: plan.alreadyApplied,
      nextClasses: [...nextClasses.values()].sort((a, b) =>
        a.className.localeCompare(b.className, 'en', { numeric: true }),
      ),
      graduated: plan.pending.filter((i) => i.action === 'GRADUATE').length,
      withdrawn: plan.pending.filter((i) => i.action === 'WITHDRAW').length,
      needsDepartment: plan.pending.filter(needsDepartment).length,
      missing: plan.missing,
      conflicts: plan.conflicts,
      canApply: plan.missing.length === 0 && plan.conflicts.length === 0,
    };
  }

  /** Runs once per Idempotency-Key; running again with a new key skips applied decisions. */
  async apply(
    auth: AuthContext,
    fromId: string,
    input: RolloverRequest,
    key: string | undefined,
  ): Promise<RolloverResult> {
    return this.idempotency.run(
      { userId: auth.userId, route: `POST /sessions/${fromId}/rollover`, key, body: input },
      () => this.applyNow(actorOf(auth), fromId, input.toSessionId),
    );
  }

  private async applyNow(
    actor: AuditActor,
    fromId: string,
    toSessionId: string,
  ): Promise<RolloverResult> {
    const plan = await this.plan(fromId, toSessionId);
    if (plan.missing.length > 0) {
      throw new AppException(
        409,
        ErrorCode.PROMOTION_DECISIONS_MISSING,
        `${plan.missing.length} student(s) have no promotion decision yet.`,
        plan.missing.map((s) => ({
          path: ['enrollments', s.enrollmentId],
          message: `${s.firstName} ${s.lastName} (${s.className}) has no decision.`,
        })),
      );
    }
    if (plan.conflicts.length > 0) {
      throw new AppException(
        409,
        ErrorCode.ROLLOVER_CONFLICT,
        `${plan.conflicts.length} student(s) need attention before the rollover.`,
        plan.conflicts.map((c) => ({ path: ['enrollments', c.enrollmentId], message: c.message })),
      );
    }

    const result: RolloverResult = {
      fromSessionId: plan.from.id,
      toSessionId: plan.to.id,
      applied: 0,
      enrollmentsCreated: 0,
      alreadyEnrolled: 0,
      graduated: 0,
      withdrawn: 0,
      needsDepartment: 0,
      skipped: plan.alreadyApplied,
    };
    const byClass = new Map<string, PlanItem[]>();
    for (const item of plan.pending) {
      const items = byClass.get(item.sourceClassId) ?? [];
      items.push(item);
      byClass.set(item.sourceClassId, items);
    }
    for (const [classId, items] of byClass) {
      await this.applyClass(actor, plan, classId, items);
      result.applied += items.length;
      result.enrollmentsCreated += items.filter((i) => i.action === 'CREATE').length;
      result.alreadyEnrolled += items.filter((i) => i.action === 'ALREADY_ENROLLED').length;
      result.graduated += items.filter((i) => i.action === 'GRADUATE').length;
      result.withdrawn += items.filter((i) => i.action === 'WITHDRAW').length;
      result.needsDepartment += items.filter(needsDepartment).length;
      // After the commit, as StudentsService.deactivate does: revoked users lose their sessions.
      for (const item of items.filter((i) => i.action === 'WITHDRAW')) {
        await this.accounts.endAllSessions(item.userId);
      }
    }
    return result;
  }

  private async applyClass(
    actor: AuditActor,
    plan: Plan,
    classId: string,
    items: PlanItem[],
  ): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const now = new Date();
        // Claim the decisions: a concurrent run claims none of them and rolls back.
        const claimed = await tx.promotionDecision.updateMany({
          where: { id: { in: items.map((i) => i.decisionId) }, appliedAt: null },
          data: { appliedAt: now },
        });
        if (claimed.count !== items.length) {
          throw new AppException(
            409,
            ErrorCode.CONFLICT,
            'Another rollover changed these students. Refresh the preview and try again.',
          );
        }
        await tx.enrollment.updateMany({
          where: { id: { in: items.map((i) => i.enrollmentId) }, status: 'ACTIVE' },
          data: { status: 'COMPLETED' },
        });
        const toCreate = items.filter((i) => i.action === 'CREATE');
        const created = await tx.enrollment.createManyAndReturn({
          data: toCreate.map((i) => ({
            studentId: i.studentId,
            sessionId: plan.to.id,
            classId: i.nextClassId!,
            departmentId: targetDepartment(i),
          })),
        });
        const graduating = items.filter((i) => i.action === 'GRADUATE');
        await tx.student.updateMany({
          where: { id: { in: graduating.map((i) => i.studentId) } },
          data: { status: 'GRADUATED' },
        });
        const withdrawing = items.filter((i) => i.action === 'WITHDRAW');
        await tx.student.updateMany({
          where: { id: { in: withdrawing.map((i) => i.studentId) } },
          data: { status: 'WITHDRAWN' },
        });
        const revokedUsers = await tx.user.findMany({
          where: { id: { in: withdrawing.map((i) => i.userId) } },
          select: { id: true, status: true },
        });
        const accountBefore = new Map(revokedUsers.map((u) => [u.id, u.status]));
        await tx.user.updateMany({
          where: { id: { in: withdrawing.map((i) => i.userId) } },
          data: { status: 'REVOKED' },
        });

        const rollover = { fromSessionId: plan.from.id, toSessionId: plan.to.id };
        const entries: AuditEntry[] = items.map((i) => ({
          actor,
          action: AuditAction.ENROLLMENT_CHANGED,
          entityType: AuditEntity.ENROLLMENT,
          entityId: i.enrollmentId,
          before: { status: 'ACTIVE' },
          after: { status: 'COMPLETED' },
          meta: { change: 'completed', outcome: i.outcome, ...rollover },
        }));
        for (const row of created) {
          const item = toCreate.find((i) => i.studentId === row.studentId)!;
          entries.push({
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
            meta: { change: 'created', outcome: item.outcome, ...rollover },
          });
        }
        for (const i of graduating) {
          entries.push({
            actor,
            action: AuditAction.STUDENT_UPDATED,
            entityType: AuditEntity.STUDENT,
            entityId: i.studentId,
            before: { status: i.studentStatus },
            after: { status: 'GRADUATED' },
            meta: { reason: 'promotion', ...rollover },
          });
        }
        for (const i of withdrawing) {
          entries.push({
            actor,
            action: AuditAction.USER_REVOKED,
            entityType: AuditEntity.STUDENT,
            entityId: i.studentId,
            before: { status: i.studentStatus, accountStatus: accountBefore.get(i.userId) ?? null },
            after: { status: 'WITHDRAWN', accountStatus: 'REVOKED' },
            meta: { reason: 'promotion', ...rollover },
          });
        }
        const count = (action: Action) => items.filter((i) => i.action === action).length;
        entries.push({
          actor,
          action: AuditAction.PROMOTION_APPLIED,
          entityType: AuditEntity.ACADEMIC_SESSION,
          entityId: plan.from.id,
          meta: {
            ...rollover,
            classId,
            applied: items.length,
            enrollmentsCreated: created.length,
            alreadyEnrolled: count('ALREADY_ENROLLED'),
            graduated: graduating.length,
            withdrawn: withdrawing.length,
          },
        });
        await this.audit.recordMany(tx, entries);
      },
      { timeout: CLASS_TX_TIMEOUT_MS },
    );
  }

  /** Reads both sessions and works out what applying would do. Writes nothing. */
  private async plan(fromId: string, toSessionId: string): Promise<Plan> {
    const from = await this.academic.resolveSession(this.prisma, fromId);
    const to = await this.academic.requireSession(this.prisma, toSessionId, 'toSessionId');
    if (to.id === from.id || to.startDate <= from.startDate) {
      const message = `Choose a session that starts after ${from.name}.`;
      throw new AppException(400, ErrorCode.VALIDATION_FAILED, message, [
        { path: ['toSessionId'], message },
      ] satisfies ErrorDetail[]);
    }
    const enrollments = await this.prisma.enrollment.findMany({
      where: { sessionId: from.id, ...inPromotionScope },
      include: { student: true, schoolClass: true, promotion: { include: { nextClass: true } } },
      orderBy: [
        { schoolClass: { sortOrder: 'asc' } },
        { student: { lastName: 'asc' } },
        { student: { firstName: 'asc' } },
      ],
    });
    const existing = new Map(
      (
        await this.prisma.enrollment.findMany({
          where: { sessionId: to.id, studentId: { in: enrollments.map((e) => e.studentId) } },
          include: { schoolClass: true },
        })
      ).map((e) => [e.studentId, e]),
    );

    const plan: Plan = {
      from,
      to,
      total: enrollments.length,
      decided: 0,
      alreadyApplied: 0,
      pending: [],
      missing: [],
      conflicts: [],
    };
    for (const e of enrollments) {
      const who: RolloverStudent = {
        enrollmentId: e.id,
        studentId: e.studentId,
        admissionNumber: e.student.admissionNumber,
        firstName: e.student.firstName,
        lastName: e.student.lastName,
        className: e.schoolClass.name,
      };
      const decision = e.promotion;
      if (!decision) {
        plan.missing.push(who);
        continue;
      }
      plan.decided += 1;
      if (decision.appliedAt) {
        plan.alreadyApplied += 1;
        continue;
      }
      const name = personName(e.student);
      const conflict = (existingClassName: string, message: string) =>
        plan.conflicts.push({ ...who, existingClassName, message });
      const already = existing.get(e.studentId);
      if (e.student.status !== 'ACTIVE' && decision.outcome !== 'WITHDRAWN') {
        conflict(
          already?.schoolClass.name ?? '',
          `${name} is no longer active. Record Withdrawn for them, or reactivate them.`,
        );
        continue;
      }
      let action: Action;
      if (outcomeHasNextClass(decision.outcome)) {
        if (already && already.classId !== decision.nextClassId) {
          conflict(
            already.schoolClass.name,
            `${name} is already in ${already.schoolClass.name} for ${to.name}, not ${decision.nextClass?.name ?? 'the chosen class'}.`,
          );
          continue;
        }
        action = already ? 'ALREADY_ENROLLED' : 'CREATE';
      } else {
        if (already) {
          conflict(
            already.schoolClass.name,
            `${name} is marked ${decision.outcome === 'GRADUATED' ? 'Graduated' : 'Withdrawn'} but is already in ${already.schoolClass.name} for ${to.name}.`,
          );
          continue;
        }
        action = decision.outcome === 'GRADUATED' ? 'GRADUATE' : 'WITHDRAW';
      }
      plan.pending.push({
        decisionId: decision.id,
        enrollmentId: e.id,
        studentId: e.studentId,
        userId: e.student.userId,
        studentStatus: e.student.status,
        outcome: decision.outcome,
        action,
        sourceClassId: e.classId,
        sourceLevel: e.schoolClass.level,
        departmentId: e.departmentId,
        nextClassId: decision.nextClassId,
        nextClassName: decision.nextClass?.name ?? null,
        nextLevel: decision.nextClass?.level ?? null,
      });
    }
    return plan;
  }
}
