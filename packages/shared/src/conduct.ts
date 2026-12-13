/**
 * Affective domain and attendance (the school's report card template, 13 Dec 2026). The class
 * teacher rates six traits from 1 to 10 and enters the days each student was present; the
 * Admin sets the days school opened once per term. Days absent is computed, never typed.
 */

export const AFFECTIVE_TRAITS = [
  { key: 'punctuality', label: 'Punctuality' },
  { key: 'neatness', label: 'Neatness' },
  { key: 'honesty', label: 'Honesty' },
  { key: 'cooperation', label: 'Cooperation' },
  { key: 'attentiveness', label: 'Attentiveness' },
  { key: 'leadership', label: 'Leadership' },
] as const;

export type AffectiveTrait = (typeof AFFECTIVE_TRAITS)[number]['key'];

export const AFFECTIVE_TRAIT_KEYS: readonly AffectiveTrait[] = AFFECTIVE_TRAITS.map((t) => t.key);

export const TRAIT_MIN = 1;
export const TRAIT_MAX = 10;

/** Highest "days school opened" an Admin can enter for a term. */
export const MAX_DAYS_OPENED = 366;

export function isValidTraitValue(value: number): boolean {
  return Number.isInteger(value) && value >= TRAIT_MIN && value <= TRAIT_MAX;
}

/** Days absent from the term's days opened and the student's days present; null if either is missing. */
export function daysAbsent(opened: number | null, present: number | null): number | null {
  if (opened === null || present === null) return null;
  return Math.max(0, opened - present);
}
