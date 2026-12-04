import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type ClassComments,
  type CommentBank,
  type CommentRow,
  type ErrorDetail,
  ErrorCode,
  Role,
  type SaveCommentsRequest,
  type SaveCommentsResponse,
  type SavePrincipalCommentsRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import { notFound, PolicyService } from '../auth/policy.service';
import { GradeBandsService } from '../settings/grade-bands.service';
import { SettingsService } from '../settings/settings.service';
import { computeClassResults } from './class-results';
import {
  type ClassRoster,
  loadClassResults,
  loadClassRoster,
  lockClassTerm,
  loadPublication,
  lockState,
  resultsLocked,
  type TermScope,
} from './results-scope';

type Db = PrismaService | Tx;
type Kind = 'classTeacher' | 'principal';

interface StoredComment {
  id: string;
  enrollmentId: string;
  classTeacherComment: string | null;
  classTeacherCommentAt: Date | null;
  principalComment: string | null;
  principalCommentAt: Date | null;
}

const iso = (date: Date | null) => (date ? date.toISOString() : null);
const clean = (text: string | null) => (text === null || text === '' ? null : text);

/** Class teacher and principal comments (BE-4.3, Q9). */
@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly bands: GradeBandsService,
    private readonly settings: SettingsService,
  ) {}

  async get(auth: AuthContext, scope: { classId: string; termId: string }): Promise<ClassComments> {
    const term = await this.policy.assertCanViewComments(auth, scope);
    const roster = await loadClassRoster(this.prisma, scope.classId, term.sessionId);
    const [rows, showPrincipalComment, publication] = await Promise.all([
      this.rows(this.prisma, roster, term),
      this.settings.get('reportCard.showPrincipalComment'),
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
      locked: lock.locked,
      lockedReason: lock.reason,
      canEdit: auth.role === Role.TEACHER && !lock.locked,
      canEditPrincipal: this.policy.isAdmin(auth) && publication?.status !== 'PUBLISHED',
      showPrincipalComment,
      completion: {
        comments: rows.filter((r) => r.classTeacherComment !== null).length,
        total: rows.length,
      },
      rows,
    };
  }

  /** The class teacher's comments: scope and lock as ADR-0007/0010, audited `comment.changed`. */
  async saveClassTeacher(
    auth: AuthContext,
    scope: { classId: string; termId: string },
    body: SaveCommentsRequest,
  ): Promise<SaveCommentsResponse> {
    return this.prisma.$transaction(async (tx) => {
      await lockClassTerm(tx, scope, 'shared');
      const { term, teacherId } = await this.policy.assertCanEditComments(auth, scope, tx);
      const rows = body.rows.map((row) => ({
        enrollmentId: row.enrollmentId,
        text: clean(row.classTeacherComment),
        updatedAt: row.updatedAt,
      }));
      return this.save(tx, auth, scope, term, 'classTeacher', rows, (text, now) => ({
        classTeacherComment: text,
        classTeacherCommentAt: now,
        classTeacherId: teacherId,
      }));
    });
  }

  /**
   * The principal's comments (Admins). Only shown on report cards when the setting is on (Q9);
   * locked only by publishing, not by the term closing.
   */
  async savePrincipal(
    auth: AuthContext,
    scope: { classId: string; termId: string },
    body: SavePrincipalCommentsRequest,
  ): Promise<SaveCommentsResponse> {
    return this.prisma.$transaction(async (tx) => {
      if (!this.policy.isAdmin(auth)) throw notFound();
      await lockClassTerm(tx, scope, 'shared');
      const term = await this.policy.assertCanViewComments(auth, scope, tx);
      if ((await loadPublication(tx, scope))?.status === 'PUBLISHED') {
        throw resultsLocked('PUBLISHED');
      }
      const rows = body.rows.map((row) => ({
        enrollmentId: row.enrollmentId,
        text: clean(row.principalComment),
        updatedAt: row.updatedAt,
      }));
      return this.save(tx, auth, scope, term, 'principal', rows, (text, now) => ({
        principalComment: text,
        principalCommentAt: now,
        principalCommentById: auth.userId,
      }));
    });
  }

  async commentBank(): Promise<CommentBank> {
    return { items: await this.settings.get('comments.bank') };
  }

  private async save(
    tx: Tx,
    auth: AuthContext,
    scope: { classId: string; termId: string },
    term: TermScope,
    kind: Kind,
    rows: { enrollmentId: string; text: string | null; updatedAt?: string | null }[],
    data: (
      text: string | null,
      now: Date,
    ) => Omit<Prisma.TermCommentUncheckedCreateInput, 'enrollmentId' | 'termId'>,
  ): Promise<SaveCommentsResponse> {
    const roster = await loadClassRoster(tx, scope.classId, term.sessionId);
    const inClass = new Set(roster.students.map((s) => s.enrollmentId));
    const outsiders: ErrorDetail[] = rows.flatMap((row, index) =>
      inClass.has(row.enrollmentId)
        ? []
        : [{ path: ['rows', index, 'enrollmentId'], message: 'This student is not in the class.' }],
    );
    if (outsiders.length > 0) {
      throw new AppException(
        400,
        ErrorCode.VALIDATION_FAILED,
        'Some rows are not in this class.',
        outsiders,
      );
    }

    const existing = await this.loadComments(
      tx,
      scope.termId,
      rows.map((r) => r.enrollmentId),
    );
    const textOf = (c: StoredComment | undefined) =>
      (kind === 'classTeacher' ? c?.classTeacherComment : c?.principalComment) ?? null;
    const atOf = (c: StoredComment | undefined) =>
      iso((kind === 'classTeacher' ? c?.classTeacherCommentAt : c?.principalCommentAt) ?? null);

    const stale: ErrorDetail[] = [];
    rows.forEach((row, index) => {
      if (row.updatedAt !== undefined && row.updatedAt !== atOf(existing.get(row.enrollmentId))) {
        stale.push({ path: ['rows', index], message: 'Changed elsewhere. Reload this comment.' });
      }
    });
    if (stale.length > 0) {
      throw new AppException(
        409,
        ErrorCode.STALE_ROW,
        'Some comments were changed in another tab or by someone else. Reload them.',
        stale,
      );
    }

    const now = new Date();
    const entries: AuditEntry[] = [];
    for (const row of rows) {
      const current = existing.get(row.enrollmentId);
      const before = textOf(current);
      if (before === row.text) continue;
      const saved = await tx.termComment.upsert({
        where: { enrollmentId_termId: { enrollmentId: row.enrollmentId, termId: scope.termId } },
        create: { enrollmentId: row.enrollmentId, termId: scope.termId, ...data(row.text, now) },
        update: data(row.text, now),
      });
      entries.push({
        actor: actorOf(auth),
        action: AuditAction.COMMENT_CHANGED,
        entityType: AuditEntity.TERM_COMMENT,
        entityId: saved.id,
        before: { comment: before },
        after: { comment: row.text },
        meta: {
          kind,
          enrollmentId: row.enrollmentId,
          classId: scope.classId,
          termId: scope.termId,
        },
      });
    }
    await this.audit.recordMany(tx, entries);

    const wanted = new Set(rows.map((r) => r.enrollmentId));
    const all = await this.rows(tx, roster, term);
    const byId = new Map(all.map((r) => [r.enrollmentId, r]));
    return {
      changed: entries.length,
      rows: rows
        .map((r) => byId.get(r.enrollmentId))
        .filter((r): r is CommentRow => !!r && wanted.has(r.enrollmentId)),
    };
  }

  private async rows(db: Db, roster: ClassRoster, term: TermScope): Promise<CommentRow[]> {
    const [results, bands, comments] = await Promise.all([
      loadClassResults(db, roster, term.id),
      this.bands.forLevel(roster.level, db),
      this.loadComments(
        db,
        term.id,
        roster.students.map((s) => s.enrollmentId),
      ),
    ]);
    const computed = computeClassResults(roster, results, bands);
    return roster.students.map((student) => {
      const c = comments.get(student.enrollmentId);
      const r = computed.students.get(student.enrollmentId);
      return {
        enrollmentId: student.enrollmentId,
        admissionNumber: student.admissionNumber,
        firstName: student.firstName,
        middleName: student.middleName,
        lastName: student.lastName,
        classTeacherComment: c?.classTeacherComment ?? null,
        classTeacherCommentAt: iso(c?.classTeacherCommentAt ?? null),
        principalComment: c?.principalComment ?? null,
        principalCommentAt: iso(c?.principalCommentAt ?? null),
        average: r?.average ?? null,
        subjects: { complete: r?.completeSubjects ?? 0, total: r?.offeredSubjects ?? 0 },
      };
    });
  }

  private async loadComments(
    db: Db,
    termId: string,
    enrollmentIds: string[],
  ): Promise<Map<string, StoredComment>> {
    const rows = await db.termComment.findMany({
      where: { termId, enrollmentId: { in: enrollmentIds } },
    });
    return new Map(rows.map((row) => [row.enrollmentId, row]));
  }
}
