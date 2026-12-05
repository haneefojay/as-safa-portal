import { Injectable } from '@nestjs/common';
import { AuditAction, AuditEntity, type ClassLevel, isSubjectSelectionLevel } from '@asafa/shared';
import { type Prisma } from '../../generated/prisma/client';
import { type PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { COMPLETE_RESULT, onTermRoster } from './results-scope';

type Db = PrismaService | Tx;

interface ResultScope {
  classId: string;
  sessionId: string;
  subjectIds: string[];
  enrollmentIds?: string[];
}

const scopeWhere = (scope: ResultScope): Prisma.ResultWhereInput => ({
  deletedAt: null,
  subjectId: { in: scope.subjectIds },
  enrollment: {
    classId: scope.classId,
    sessionId: scope.sessionId,
    ...(scope.enrollmentIds ? { id: { in: scope.enrollmentIds } } : {}),
  },
});

/**
 * Results questions asked by other modules (BE-2 rules that protect results, BE-4 counts).
 * Global through AcademicModule so the academic modules need no import of the results module.
 */
@Injectable()
export class ResultsLookup {
  constructor(private readonly audit: AuditService) {}

  /** Subjects (of those given) with any result in this class and session, any term. */
  async subjectsWithResults(tx: Db, scope: ResultScope): Promise<string[]> {
    if (scope.subjectIds.length === 0) return [];
    const rows = await tx.result.findMany({
      where: scopeWhere(scope),
      select: { subjectId: true },
      distinct: ['subjectId'],
    });
    return rows.map((row) => row.subjectId);
  }

  /**
   * Soft-delete results for removed subjects (the `force: true` path). One `score.changed`
   * audit row per result with the scores before and `meta.removed`, so a lost mark can be
   * traced and restored by hand.
   */
  async softDeleteForSubjects(tx: Tx, actor: AuditActor, scope: ResultScope): Promise<number> {
    if (scope.subjectIds.length === 0) return 0;
    const rows = await tx.result.findMany({ where: scopeWhere(scope) });
    if (rows.length === 0) return 0;
    await tx.result.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { deletedAt: new Date(), updatedById: actor.userId },
    });
    await this.audit.recordMany(
      tx,
      rows.map((row) => ({
        actor,
        action: AuditAction.SCORE_CHANGED,
        entityType: AuditEntity.RESULT,
        entityId: row.id,
        before: {
          test1: row.test1,
          test2: row.test2,
          exam: row.exam,
          test1Absent: row.test1Absent,
          test2Absent: row.test2Absent,
          examAbsent: row.examAbsent,
        },
        meta: {
          removed: true,
          reason: 'subject removed',
          enrollmentId: row.enrollmentId,
          subjectId: row.subjectId,
          termId: row.termId,
        },
      })),
    );
    return rows.length;
  }

  /** Any result for this enrollment. */
  async enrollmentHasResults(tx: Db, enrollmentId: string): Promise<boolean> {
    const count = await tx.result.count({ where: { enrollmentId, deletedAt: null } });
    return count > 0;
  }

  /**
   * `{ entered, total }` for a teacher's assignment in a term (`GET /me/assignments`):
   * students offering the subject (withdrawn students left out) and how many have a
   * complete result.
   */
  async completion(
    db: Db,
    scope: {
      classId: string;
      subjectId: string;
      sessionId: string;
      termId: string;
      level: ClassLevel;
    },
  ): Promise<{ entered: number; total: number }> {
    const offering: Prisma.EnrollmentWhereInput = {
      classId: scope.classId,
      sessionId: scope.sessionId,
      ...onTermRoster(scope.termId),
      ...(isSubjectSelectionLevel(scope.level)
        ? { subjects: { some: { subjectId: scope.subjectId } } }
        : {}),
    };
    const [total, entered] = await Promise.all([
      db.enrollment.count({ where: offering }),
      db.result.count({
        where: {
          termId: scope.termId,
          subjectId: scope.subjectId,
          deletedAt: null,
          enrollment: offering,
          ...COMPLETE_RESULT,
        },
      }),
    ]);
    return { entered, total };
  }
}
