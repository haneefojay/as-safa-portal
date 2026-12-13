import { Injectable } from '@nestjs/common';
import {
  AFFECTIVE_TRAIT_KEYS,
  type AffectiveValues,
  AuditAction,
  AuditEntity,
  type ClassConduct,
  type ConductRow,
  type ErrorDetail,
  ErrorCode,
  Role,
  type SaveConductRequest,
  type SaveConductResponse,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import { PolicyService } from '../auth/policy.service';
import { conductComplete } from '../report-cards/report-card.service';
import {
  type ClassRoster,
  loadClassRoster,
  loadPublication,
  lockClassTerm,
  lockState,
  type TermScope,
} from './results-scope';

type Db = PrismaService | Tx;

type Conduct = AffectiveValues & { daysPresent: number | null };

const FIELDS = [
  'daysPresent',
  ...AFFECTIVE_TRAIT_KEYS,
] as const satisfies readonly (keyof Conduct)[];

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/**
 * Affective domain and attendance (the school's template, 13 Dec 2026): the class teacher rates
 * six traits from 1 to 10 and enters each student's days present. Same scope, lock and stale-row
 * rules as the class teacher comment (BE-4.3); stored on `TermComment`.
 */
@Injectable()
export class ConductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
  ) {}

  async get(auth: AuthContext, scope: { classId: string; termId: string }): Promise<ClassConduct> {
    const term = await this.policy.assertCanViewComments(auth, scope);
    const roster = await loadClassRoster(this.prisma, scope.classId, term);
    const [rows, publication] = await Promise.all([
      this.rows(this.prisma, roster, term),
      loadPublication(this.prisma, scope),
    ]);
    const lock = lockState(term, publication);
    return {
      classId: roster.classId,
      className: roster.className,
      term: {
        id: term.id,
        name: term.name,
        sessionName: term.sessionName,
        isActive: term.isActive,
      },
      daysOpened: term.daysOpened,
      locked: lock.locked,
      lockedReason: lock.reason,
      canEdit: auth.role === Role.TEACHER && !lock.locked,
      completion: { complete: rows.filter((r) => r.complete).length, total: rows.length },
      rows,
    };
  }

  /** The class teacher only (404 otherwise), while unlocked; audited `conduct.changed`. */
  async save(
    auth: AuthContext,
    scope: { classId: string; termId: string },
    body: SaveConductRequest,
  ): Promise<SaveConductResponse> {
    return this.prisma.$transaction(async (tx) => {
      await lockClassTerm(tx, scope, 'shared');
      const { term, teacherId } = await this.policy.assertCanEditComments(auth, scope, tx);
      const roster = await loadClassRoster(tx, scope.classId, term);
      const inClass = new Set(roster.students.map((s) => s.enrollmentId));

      const problems: ErrorDetail[] = [];
      body.rows.forEach((row, index) => {
        if (!inClass.has(row.enrollmentId)) {
          problems.push({
            path: ['rows', index, 'enrollmentId'],
            message: 'This student is not in the class.',
          });
        } else if (
          term.daysOpened !== null &&
          row.daysPresent !== null &&
          row.daysPresent > term.daysOpened
        ) {
          problems.push({
            path: ['rows', index, 'daysPresent'],
            message: `At most ${term.daysOpened}: school opened ${term.daysOpened} days this term.`,
          });
        }
      });
      if (problems.length > 0) {
        throw new AppException(
          400,
          ErrorCode.VALIDATION_FAILED,
          'Some rows could not be saved.',
          problems,
        );
      }

      const existing = new Map(
        (
          await tx.termComment.findMany({
            where: {
              termId: scope.termId,
              enrollmentId: { in: body.rows.map((r) => r.enrollmentId) },
            },
          })
        ).map((r) => [r.enrollmentId, r]),
      );

      const stale: ErrorDetail[] = [];
      body.rows.forEach((row, index) => {
        const at = iso(existing.get(row.enrollmentId)?.conductAt ?? null);
        if (row.updatedAt !== undefined && row.updatedAt !== at) {
          stale.push({ path: ['rows', index], message: 'Changed elsewhere. Reload this row.' });
        }
      });
      if (stale.length > 0) {
        throw new AppException(
          409,
          ErrorCode.STALE_ROW,
          'Some rows were changed in another tab or by someone else. Reload them.',
          stale,
        );
      }

      const now = new Date();
      const entries: AuditEntry[] = [];
      for (const row of body.rows) {
        const current = existing.get(row.enrollmentId);
        const before = pick(current);
        const after = pick(row);
        if (FIELDS.every((f) => before[f] === after[f])) continue;
        const data = { ...after, conductById: teacherId, conductAt: now };
        const saved = await tx.termComment.upsert({
          where: { enrollmentId_termId: { enrollmentId: row.enrollmentId, termId: scope.termId } },
          create: { enrollmentId: row.enrollmentId, termId: scope.termId, ...data },
          update: data,
        });
        entries.push({
          actor: actorOf(auth),
          action: AuditAction.CONDUCT_CHANGED,
          entityType: AuditEntity.TERM_COMMENT,
          entityId: saved.id,
          before,
          after,
          meta: { enrollmentId: row.enrollmentId, classId: scope.classId, termId: scope.termId },
        });
      }
      await this.audit.recordMany(tx, entries);

      const wanted = new Set(body.rows.map((r) => r.enrollmentId));
      const all = await this.rows(tx, roster, term);
      return { changed: entries.length, rows: all.filter((r) => wanted.has(r.enrollmentId)) };
    });
  }

  private async rows(db: Db, roster: ClassRoster, term: TermScope): Promise<ConductRow[]> {
    const records = new Map(
      (
        await db.termComment.findMany({
          where: {
            termId: term.id,
            enrollmentId: { in: roster.students.map((s) => s.enrollmentId) },
          },
        })
      ).map((r) => [r.enrollmentId, r]),
    );
    return roster.students.map((student) => {
      const record = records.get(student.enrollmentId);
      return {
        enrollmentId: student.enrollmentId,
        admissionNumber: student.admissionNumber,
        firstName: student.firstName,
        middleName: student.middleName,
        lastName: student.lastName,
        ...pick(record),
        conductAt: iso(record?.conductAt ?? null),
        complete: conductComplete(record),
      };
    });
  }
}

/** The conduct fields of a stored row or a request row (missing → null). */
function pick(source: Partial<Conduct> | undefined | null): Conduct {
  return Object.fromEntries(FIELDS.map((f) => [f, source?.[f] ?? null])) as Conduct;
}
