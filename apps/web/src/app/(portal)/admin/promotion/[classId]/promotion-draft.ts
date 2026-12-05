import {
  type PromotionClass,
  type PromotionOutcome,
  type PromotionStudent,
  type SavePromotionDecisionsRequest,
  outcomeHasNextClass,
  promotionDecisionInputSchema,
} from '@asafa/shared';
import { isApiError } from '@/lib/api-client';

/**
 * FE-7.1: the decisions being edited on one class's promotion screen, kept apart from what the
 * API last returned so Save sends only the rows that changed. Nothing here looks at scores
 * (brief §5.9): the only pre-fill is the API's next-class suggestion.
 */

export type DraftRow = { outcome: PromotionOutcome | null; nextClassId: string | null };

/** enrollmentId → the row as it stands on screen. */
export type Draft = ReadonlyMap<string, DraftRow>;

export function isApplied(student: PromotionStudent): boolean {
  return Boolean(student.decision?.appliedAt);
}

function savedRow(student: PromotionStudent): DraftRow {
  return {
    outcome: student.decision?.outcome ?? null,
    nextClassId: student.decision?.nextClassId ?? null,
  };
}

export function draftFrom(data: PromotionClass): Draft {
  return new Map(data.students.map((student) => [student.enrollmentId, savedRow(student)]));
}

/**
 * The next class an outcome starts with: Promoted takes the saved choice if it was a promotion,
 * else the suggestion; Repeating stays in the same class; Graduated and Withdrawn have none.
 */
export function defaultNextClass(
  data: PromotionClass,
  student: PromotionStudent,
  outcome: PromotionOutcome,
): string | null {
  if (outcome === 'REPEATED') return data.classId;
  if (outcome !== 'PROMOTED') return null;
  if (student.decision?.outcome === 'PROMOTED' && student.decision.nextClassId) {
    return student.decision.nextClassId;
  }
  return student.suggestion.outcome === 'PROMOTED' ? student.suggestion.nextClassId : null;
}

function withRow(draft: Draft, enrollmentId: string, row: DraftRow): Draft {
  const next = new Map(draft);
  next.set(enrollmentId, row);
  return next;
}

export function setOutcome(
  data: PromotionClass,
  draft: Draft,
  enrollmentId: string,
  outcome: PromotionOutcome,
): Draft {
  const student = data.students.find((s) => s.enrollmentId === enrollmentId);
  if (!student || isApplied(student)) return draft;
  const current = draft.get(enrollmentId);
  if (current?.outcome === outcome) return draft;
  return withRow(draft, enrollmentId, {
    outcome,
    nextClassId: defaultNextClass(data, student, outcome),
  });
}

export function setNextClass(draft: Draft, enrollmentId: string, nextClassId: string): Draft {
  const current = draft.get(enrollmentId);
  if (!current?.outcome || !outcomeHasNextClass(current.outcome)) return draft;
  if (current.nextClassId === nextClassId) return draft;
  return withRow(draft, enrollmentId, { ...current, nextClassId });
}

/** Every student not yet applied → Graduated (the last class, e.g. SS3). Saved with the normal PUT. */
export function markAllGraduated(data: PromotionClass, draft: Draft): Draft {
  const next = new Map(draft);
  for (const student of data.students) {
    if (!isApplied(student)) {
      next.set(student.enrollmentId, { outcome: 'GRADUATED', nextClassId: null });
    }
  }
  return next;
}

export function isRowChanged(student: PromotionStudent, draft: Draft): boolean {
  if (isApplied(student)) return false;
  const row = draft.get(student.enrollmentId);
  if (!row) return false;
  const saved = savedRow(student);
  return row.outcome !== saved.outcome || row.nextClassId !== saved.nextClassId;
}

export function changedStudents(data: PromotionClass, draft: Draft): PromotionStudent[] {
  return data.students.filter((student) => isRowChanged(student, draft));
}

/** What stops a changed row from saving, in the shared schema's words; null if it is fine. */
export function rowProblem(enrollmentId: string, row: DraftRow | undefined): string | null {
  if (!row?.outcome) return null;
  const parsed = promotionDecisionInputSchema.safeParse({ enrollmentId, ...row });
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Check this decision.');
}

export function buildPayload(data: PromotionClass, draft: Draft): SavePromotionDecisionsRequest {
  return {
    decisions: changedStudents(data, draft).flatMap((student) => {
      const row = draft.get(student.enrollmentId);
      if (!row?.outcome) return [];
      return [
        { enrollmentId: student.enrollmentId, outcome: row.outcome, nextClassId: row.nextClassId },
      ];
    }),
  };
}

/** Students with a saved decision that "Mark all as promoted" would replace (not applied ones). */
export function replacedByMarkAll(data: PromotionClass): number {
  return data.students.filter((student) => student.decision && !isApplied(student)).length;
}

/** Errors the API returned for rows of `payload` (paths `decisions.<index>.<field>`), per student. */
export function rowErrorsFrom(
  error: unknown,
  payload: SavePromotionDecisionsRequest,
): Map<string, string> {
  const errors = new Map<string, string>();
  if (!isApiError(error)) return errors;
  for (const detail of error.details) {
    const [root, index] = detail.path;
    if (root !== 'decisions' || typeof index !== 'number') continue;
    const row = payload.decisions[index];
    if (row && !errors.has(row.enrollmentId)) errors.set(row.enrollmentId, detail.message);
  }
  return errors;
}
