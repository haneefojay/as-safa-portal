/**
 * Score rules shared by the API and the score entry forms (ADR-0010).
 * Grading is in `grading.ts`, averages and positions in `ranking.ts`.
 */

export const SCORE_LIMITS = { test1: 20, test2: 20, exam: 60 } as const;

export type ScoreComponent = keyof typeof SCORE_LIMITS;

export const SCORE_COMPONENTS: readonly ScoreComponent[] = ['test1', 'test2', 'exam'];

export const MAX_TOTAL = SCORE_LIMITS.test1 + SCORE_LIMITS.test2 + SCORE_LIMITS.exam;

/** Marks a student as absent for a component (Q13). Counts as 0 in the total. */
export const ABSENT = 'ABS' as const;

/** A number, `ABS` (absent) or `null` (not entered yet). */
export type ComponentScore = number | typeof ABSENT | null;

export type ScoreRow = Record<ScoreComponent, ComponentScore>;

/**
 * Whole numbers only, from 0 to the component's limit (Q18 working default).
 * `ABS` and `null` are handled separately and are not numbers.
 */
export function isValidComponentValue(component: ScoreComponent, value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= SCORE_LIMITS[component];
}

/** Total of what has been entered: `ABS` and not-entered components count as 0. */
export function computeTotal(row: ScoreRow): number {
  return SCORE_COMPONENTS.reduce((sum, component) => {
    const value = row[component];
    return typeof value === 'number' ? sum + value : sum;
  }, 0);
}

/** A result is complete when every component is a number or `ABS` (Q13). */
export function isComplete(row: ScoreRow): boolean {
  return SCORE_COMPONENTS.every((component) => row[component] !== null);
}

/** What a component holds: a number, `ABS`, or nothing yet (Q13). */
export type ComponentState = 'scored' | 'absent' | 'empty';

export function componentState(value: number | null, absent: boolean): ComponentState {
  if (value !== null) return 'scored';
  return absent ? 'absent' : 'empty';
}

/** A stored result: score columns plus absent flags (ADR-0010). */
export interface StoredScores {
  test1: number | null;
  test2: number | null;
  exam: number | null;
  test1Absent: boolean;
  test2Absent: boolean;
  examAbsent: boolean;
}

/** Turns the stored columns into a `ScoreRow` (`ABS` where the absent flag is set). */
export function toScoreRow(stored: StoredScores): ScoreRow {
  const one = (value: number | null, absent: boolean): ComponentScore =>
    value !== null ? value : absent ? ABSENT : null;
  return {
    test1: one(stored.test1, stored.test1Absent),
    test2: one(stored.test2, stored.test2Absent),
    exam: one(stored.exam, stored.examAbsent),
  };
}

/** The reverse of `toScoreRow`. */
export function toStoredScores(row: ScoreRow): StoredScores {
  const value = (v: ComponentScore) => (typeof v === 'number' ? v : null);
  return {
    test1: value(row.test1),
    test2: value(row.test2),
    exam: value(row.exam),
    test1Absent: row.test1 === ABSENT,
    test2Absent: row.test2 === ABSENT,
    examAbsent: row.exam === ABSENT,
  };
}
