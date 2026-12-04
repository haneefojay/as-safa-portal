import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  computeTotal,
  type ErrorDetail,
  ErrorCode,
  type GradeBand,
  gradeFor,
  isComplete,
  Role,
  type SaveScoreSheetRequest,
  type SaveScoreSheetResponse,
  type ScoreComponents,
  type ScoreSheet,
  type ScoreSheetQuery,
  type ScoreSheetRow,
  toScoreRow,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import { notFound, PolicyService } from '../auth/policy.service';
import { GradeBandsService } from '../settings/grade-bands.service';
import {
  type ClassRoster,
  loadClassRoster,
  lockClassTerm,
  loadPublication,
  lockState,
  type RosterStudent,
} from './results-scope';

type Db = PrismaService | Tx;

const EMPTY: ScoreComponents = {
  test1: null,
  test2: null,
  exam: null,
  test1Absent: false,
  test2Absent: false,
  examAbsent: false,
};

const COMPONENT_KEYS = [
  'test1',
  'test2',
  'exam',
  'test1Absent',
  'test2Absent',
  'examAbsent',
] as const;

const componentsOf = (row: ScoreComponents): ScoreComponents => ({
  test1: row.test1,
  test2: row.test2,
  exam: row.exam,
  test1Absent: row.test1Absent,
  test2Absent: row.test2Absent,
  examAbsent: row.examAbsent,
});

const sameComponents = (a: ScoreComponents, b: ScoreComponents) =>
  COMPONENT_KEYS.every((key) => a[key] === b[key]);

interface StoredResult extends ScoreComponents {
  id: string;
  enrollmentId: string;
  updatedAt: Date;
  deletedAt: Date | null;
}

/** One row of a score sheet, recomputed with the shared scoring functions (ADR-0010). */
export function toSheetRow(
  student: RosterStudent,
  result: StoredResult | null,
  bands: readonly GradeBand[],
): ScoreSheetRow {
  const live = result && !result.deletedAt ? result : null;
  const components = live ? componentsOf(live) : EMPTY;
  const scoreRow = toScoreRow(components);
  const complete = isComplete(scoreRow);
  const total = computeTotal(scoreRow);
  const grade = complete ? gradeFor(total, bands) : null;
  return {
    enrollmentId: student.enrollmentId,
    admissionNumber: student.admissionNumber,
    firstName: student.firstName,
    middleName: student.middleName,
    lastName: student.lastName,
    ...components,
    total,
    grade: grade?.grade ?? null,
    remark: grade?.remark ?? null,
    complete,
    updatedAt: live ? live.updatedAt.toISOString() : null,
  };
}

/** Score sheets (BE-4.2): one class, one subject, one term. */
@Injectable()
export class ScoreSheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly bands: GradeBandsService,
  ) {}

  async get(auth: AuthContext, query: ScoreSheetQuery): Promise<ScoreSheet> {
    const term = await this.policy.assertCanViewScoreSheet(auth, query);
    const roster = await loadClassRoster(this.prisma, query.classId, term.sessionId);
    const subject = roster.subjects.find((s) => s.subjectId === query.subjectId);
    if (!subject) throw notFound();
    const students = offering(roster, query.subjectId);
    const [results, bands, publication] = await Promise.all([
      this.loadResults(this.prisma, query, students),
      this.bands.forLevel(roster.level),
      loadPublication(this.prisma, query),
    ]);
    const rows = students.map((s) => toSheetRow(s, results.get(s.enrollmentId) ?? null, bands));
    const lock = lockState(term, publication);
    return {
      classId: roster.classId,
      className: roster.className,
      classLevel: roster.level,
      subjectId: subject.subjectId,
      subjectName: subject.name,
      term: {
        id: term.id,
        name: term.name,
        sessionName: term.sessionName,
        isActive: term.isActive,
      },
      locked: lock.locked,
      lockedReason: lock.reason,
      canEdit: auth.role === Role.TEACHER && !lock.locked,
      bands,
      completion: { complete: rows.filter((r) => r.complete).length, total: rows.length },
      rows,
    };
  }

  /**
   * Upsert the submitted rows in one transaction (ADR-0010): scope and lock checked inside
   * the transaction, every row must be a student of the class offering the subject, rows
   * changed since the client loaded them → 409 STALE_ROW (nothing saved), unchanged rows are
   * skipped, and each changed row gets one `score.changed` audit entry with before/after.
   */
  async save(auth: AuthContext, body: SaveScoreSheetRequest): Promise<SaveScoreSheetResponse> {
    return this.prisma.$transaction(async (tx) => {
      await lockClassTerm(tx, body, 'shared');
      const term = await this.policy.assertCanEditScores(auth, body, tx);
      const roster = await loadClassRoster(tx, body.classId, term.sessionId);
      if (!roster.subjects.some((s) => s.subjectId === body.subjectId)) throw notFound();
      const students = new Map(offering(roster, body.subjectId).map((s) => [s.enrollmentId, s]));

      const outsiders: ErrorDetail[] = body.rows.flatMap((row, index) =>
        students.has(row.enrollmentId)
          ? []
          : [
              {
                path: ['rows', index, 'enrollmentId'],
                message: 'This student is not in the class or does not offer this subject.',
              },
            ],
      );
      if (outsiders.length > 0) {
        throw new AppException(
          400,
          ErrorCode.VALIDATION_FAILED,
          'Some rows are not on this score sheet.',
          outsiders,
        );
      }

      const existing = await this.loadResults(tx, body, [...students.values()], true);
      const stale: ErrorDetail[] = [];
      body.rows.forEach((row, index) => {
        const current = existing.get(row.enrollmentId);
        const expected = current && !current.deletedAt ? current.updatedAt.toISOString() : null;
        if (row.updatedAt !== expected) {
          stale.push({ path: ['rows', index], message: 'Changed elsewhere. Reload this row.' });
        }
      });
      if (stale.length > 0) {
        throw new AppException(
          409,
          ErrorCode.STALE_ROW,
          'Some scores were changed in another tab or by someone else. Reload those rows.',
          stale,
        );
      }

      const auditEntries: AuditEntry[] = [];
      const saved = new Map<string, StoredResult>();
      for (const row of body.rows) {
        const current = existing.get(row.enrollmentId) ?? null;
        const before = current && !current.deletedAt ? componentsOf(current) : EMPTY;
        const after = componentsOf(row);
        if (sameComponents(before, after)) {
          if (current && !current.deletedAt) saved.set(row.enrollmentId, current);
          continue;
        }
        const result = await tx.result.upsert({
          where: {
            enrollmentId_subjectId_termId: {
              enrollmentId: row.enrollmentId,
              subjectId: body.subjectId,
              termId: body.termId,
            },
          },
          create: {
            enrollmentId: row.enrollmentId,
            subjectId: body.subjectId,
            termId: body.termId,
            ...after,
            enteredById: auth.userId,
            updatedById: auth.userId,
          },
          update: { ...after, updatedById: auth.userId, deletedAt: null },
        });
        saved.set(row.enrollmentId, result);
        auditEntries.push({
          actor: actorOf(auth),
          action: AuditAction.SCORE_CHANGED,
          entityType: AuditEntity.RESULT,
          entityId: result.id,
          before: { ...before },
          after: { ...after },
          meta: {
            enrollmentId: row.enrollmentId,
            classId: body.classId,
            subjectId: body.subjectId,
            termId: body.termId,
          },
        });
      }
      await this.audit.recordMany(tx, auditEntries);

      const bands = await this.bands.forLevel(roster.level, tx);
      return {
        changed: auditEntries.length,
        rows: body.rows.map((row) =>
          toSheetRow(students.get(row.enrollmentId)!, saved.get(row.enrollmentId) ?? null, bands),
        ),
      };
    });
  }

  private async loadResults(
    db: Db,
    scope: { subjectId: string; termId: string },
    students: RosterStudent[],
    includeDeleted = false,
  ): Promise<Map<string, StoredResult>> {
    const rows = await db.result.findMany({
      where: {
        subjectId: scope.subjectId,
        termId: scope.termId,
        enrollmentId: { in: students.map((s) => s.enrollmentId) },
        ...(includeDeleted ? {} : { deletedAt: null }),
      },
    });
    return new Map(rows.map((row) => [row.enrollmentId, row]));
  }
}

/** Students of the roster who offer the subject. */
export function offering(roster: ClassRoster, subjectId: string): RosterStudent[] {
  return roster.students.filter((s) => s.subjectIds.includes(subjectId));
}
