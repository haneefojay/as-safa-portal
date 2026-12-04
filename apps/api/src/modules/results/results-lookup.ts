import { Injectable } from '@nestjs/common';
import { type Tx } from '../../infra/prisma/prisma.service';

/**
 * Whether results exist, for the BE-2 rules that protect them: removing a subject from a
 * class or a student (409 SUBJECT_HAS_RESULTS unless `force`) and moving a student to another
 * class (409 ENROLLMENT_HAS_RESULTS).
 *
 * The Result table arrives in BE-4.2. Until then nothing has results, so every check passes.
 * Agreed with Haneef on 4 Dec 2026.
 */
@Injectable()
export class ResultsLookup {
  /** Any result for these subjects in this class and session (optionally only these enrollments). */
  // eslint-disable-next-line @typescript-eslint/require-await -- body arrives in BE-4.2
  async subjectsWithResults(
    _tx: Tx,
    _scope: { classId: string; sessionId: string; subjectIds: string[]; enrollmentIds?: string[] },
  ): Promise<string[]> {
    // TODO(BE-4.2): SELECT DISTINCT subjectId FROM Result (not soft-deleted) for the scope.
    return [];
  }

  /** Soft-delete results for removed subjects (the `force: true` path). Audited by the caller. */
  // eslint-disable-next-line @typescript-eslint/require-await -- body arrives in BE-4.2
  async softDeleteForSubjects(
    _tx: Tx,
    _scope: { classId: string; sessionId: string; subjectIds: string[]; enrollmentIds?: string[] },
  ): Promise<number> {
    // TODO(BE-4.2): set deletedAt and write one audit row per result.
    return 0;
  }

  /** Any result for this enrollment. */
  // eslint-disable-next-line @typescript-eslint/require-await -- body arrives in BE-4.2
  async enrollmentHasResults(_tx: Tx, _enrollmentId: string): Promise<boolean> {
    // TODO(BE-4.2): EXISTS (SELECT 1 FROM Result WHERE enrollmentId = ... AND deletedAt IS NULL).
    return false;
  }
}
