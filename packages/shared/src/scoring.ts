/**
 * Score rules shared by the API and the score entry forms (ADR-0010).
 * Grading and ranking arrive in BE-4.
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
