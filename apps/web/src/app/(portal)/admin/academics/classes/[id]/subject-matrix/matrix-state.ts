import {
  type SubjectMatrix,
  type UpdateSubjectMatrixRequest,
  subjectGroupConflicts,
  subjectGroupsWithNone,
} from '@asafa/shared';
import { isApiError } from '@/lib/api-client';

export type MatrixRow = SubjectMatrix['rows'][number];
export type MatrixSubject = SubjectMatrix['subjects'][number];
export type MatrixGroup = SubjectMatrix['groups'][number];

/** The Admin's ticks, per enrollment, before they are saved. */
export type Draft = ReadonlyMap<string, readonly string[]>;

/** Ticks in the class's subject order, so comparisons and payloads are stable. */
function ordered(matrix: SubjectMatrix, ids: Iterable<string>): string[] {
  const chosen = new Set(ids);
  return matrix.subjects.map((s) => s.subjectId).filter((id) => chosen.has(id));
}

export function draftFrom(matrix: SubjectMatrix): Draft {
  return new Map(matrix.rows.map((row) => [row.enrollmentId, ordered(matrix, row.subjectIds)]));
}

export function toggle(
  matrix: SubjectMatrix,
  draft: Draft,
  enrollmentId: string,
  subjectId: string,
  checked: boolean,
): Draft {
  const current = new Set(draft.get(enrollmentId) ?? []);
  if (checked) current.add(subjectId);
  else current.delete(subjectId);
  return new Map(draft).set(enrollmentId, ordered(matrix, current));
}

/** Replaces a row's ticks with last session's subjects (already limited to this class's list). */
export function copyPrevious(matrix: SubjectMatrix, draft: Draft, row: MatrixRow): Draft {
  return new Map(draft).set(row.enrollmentId, ordered(matrix, row.previousSubjectIds));
}

/** "Copy previous session" for every student who has previous subjects. */
export function copyPreviousForAll(matrix: SubjectMatrix, draft: Draft): Draft {
  let next = draft;
  for (const row of matrix.rows) {
    if (row.previousSubjectIds.length > 0) next = copyPrevious(matrix, next, row);
  }
  return next;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export function isRowChanged(matrix: SubjectMatrix, draft: Draft, row: MatrixRow): boolean {
  return !sameIds(draft.get(row.enrollmentId) ?? [], ordered(matrix, row.subjectIds));
}

/** Whether copying would change anything for this row. */
export function canCopyPrevious(matrix: SubjectMatrix, draft: Draft, row: MatrixRow): boolean {
  return (
    row.previousSubjectIds.length > 0 &&
    !sameIds(draft.get(row.enrollmentId) ?? [], ordered(matrix, row.previousSubjectIds))
  );
}

export type RowCheck = {
  /** Hard errors (more than one subject from a choose-one group): block saving. */
  conflicts: string[];
  /** Groups with nothing chosen: shown, but saving is allowed (Q3). */
  warnings: string[];
};

/** The same group rules the API applies, checked as the Admin ticks. */
export function checkRow(matrix: SubjectMatrix, draft: Draft, enrollmentId: string): RowCheck {
  const chosen = draft.get(enrollmentId) ?? [];
  const names = new Map(matrix.subjects.map((s) => [s.subjectId, s.name]));
  return {
    conflicts: subjectGroupConflicts(chosen, matrix.groups).map(
      (group) =>
        `Choose only one of ${group.subjectIds
          .filter((id) => chosen.includes(id))
          .map((id) => names.get(id) ?? 'a subject')
          .join(', ')}.`,
    ),
    warnings: subjectGroupsWithNone(chosen, matrix.groups).map(
      (group) => `No subject chosen from ${group.name}.`,
    ),
  };
}

export function changedRows(matrix: SubjectMatrix, draft: Draft): MatrixRow[] {
  return matrix.rows.filter((row) => isRowChanged(matrix, draft, row));
}

export function hasConflicts(matrix: SubjectMatrix, draft: Draft): boolean {
  return matrix.rows.some((row) => checkRow(matrix, draft, row.enrollmentId).conflicts.length > 0);
}

/**
 * `PUT /classes/:id/subject-matrix`: only the rows that changed (the API updates the rows it is
 * sent, all or nothing). Row order matters: API errors point at `rows[i]`.
 */
export function buildPayload(
  matrix: SubjectMatrix,
  draft: Draft,
  force = false,
): UpdateSubjectMatrixRequest {
  return {
    sessionId: matrix.sessionId,
    rows: changedRows(matrix, draft).map((row) => ({
      enrollmentId: row.enrollmentId,
      subjectIds: [...(draft.get(row.enrollmentId) ?? [])],
    })),
    force,
  };
}

/** Per-row messages from an API error whose details point at `['rows', i, …]` of the payload. */
export function rowErrorsFrom(
  error: unknown,
  payload: UpdateSubjectMatrixRequest,
): Map<string, string> {
  const errors = new Map<string, string>();
  if (!isApiError(error)) return errors;
  for (const detail of error.details) {
    const [root, index] = detail.path;
    if (root !== 'rows' || typeof index !== 'number') continue;
    const row = payload.rows[index];
    if (row && !errors.has(row.enrollmentId)) errors.set(row.enrollmentId, detail.message);
  }
  return errors;
}

export type MatrixColumn =
  | { kind: 'subject'; subject: MatrixSubject }
  | { kind: 'group'; group: MatrixGroup; subjects: MatrixSubject[] };

/**
 * Columns in the class's subject order, with each choose-one group's subjects side by side under
 * the group's name (placed where its first subject would be).
 */
export function matrixColumns(matrix: SubjectMatrix): MatrixColumn[] {
  const groupOf = new Map<string, MatrixGroup>();
  for (const group of matrix.groups) for (const id of group.subjectIds) groupOf.set(id, group);
  const columns: MatrixColumn[] = [];
  const placed = new Set<string>();
  for (const subject of matrix.subjects) {
    const group = groupOf.get(subject.subjectId);
    if (!group) {
      columns.push({ kind: 'subject', subject });
    } else if (!placed.has(group.id)) {
      placed.add(group.id);
      columns.push({
        kind: 'group',
        group,
        subjects: matrix.subjects.filter((s) => groupOf.get(s.subjectId)?.id === group.id),
      });
    }
  }
  return columns;
}
