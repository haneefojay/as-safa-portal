/**
 * Promotion helpers shared by the API and the web screens (BE-7, brief §5.9). The school
 * decides every outcome: nothing here looks at scores. Pure functions only.
 */

export const PROMOTION_OUTCOMES = ['PROMOTED', 'REPEATED', 'GRADUATED', 'WITHDRAWN'] as const;
export type PromotionOutcome = (typeof PROMOTION_OUTCOMES)[number];

export const PROMOTION_OUTCOME_LABELS: Record<PromotionOutcome, string> = {
  PROMOTED: 'Promoted',
  REPEATED: 'Repeating',
  GRADUATED: 'Graduated',
  WITHDRAWN: 'Withdrawn',
};

/** PROMOTED and REPEATED place the student in a class next session; the others do not. */
export function outcomeHasNextClass(outcome: PromotionOutcome): boolean {
  return outcome === 'PROMOTED' || outcome === 'REPEATED';
}

export interface ClassForSuggestion {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export type NextClassSuggestion =
  { outcome: 'PROMOTED'; nextClassId: string } | { outcome: 'GRADUATED'; nextClassId: null };

const ARM = /(\d)\s*([A-Za-z])$/;

/** The arm letter of a class name (Q23: arms are classes such as "JSS1 A"), or null. */
export function classArm(name: string): string | null {
  const match = ARM.exec(name.trim());
  return match ? match[2]!.toUpperCase() : null;
}

/** The class name without its arm: "JSS1 A" → "JSS1". */
function classBase(name: string): string {
  return name.trim().replace(ARM, '$1').toUpperCase();
}

/**
 * The suggested next class (BE-7.1): among active classes with a higher `sortOrder` (ignoring
 * other arms of the same class), the lowest `sortOrder`. Arms that share it prefer the same
 * arm letter, then the first by name. No later class (e.g. SS3) suggests GRADUATED.
 * Only a suggestion: the Admin records the school's decision.
 */
export function suggestNextClass(
  current: ClassForSuggestion,
  classes: readonly ClassForSuggestion[],
): NextClassSuggestion {
  const base = classBase(current.name);
  const later = classes.filter(
    (c) =>
      c.isActive &&
      c.id !== current.id &&
      c.sortOrder > current.sortOrder &&
      classBase(c.name) !== base,
  );
  if (later.length === 0) return { outcome: 'GRADUATED', nextClassId: null };
  const lowest = Math.min(...later.map((c) => c.sortOrder));
  const candidates = later
    .filter((c) => c.sortOrder === lowest)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const arm = classArm(current.name);
  const sameArm = arm ? candidates.find((c) => classArm(c.name) === arm) : undefined;
  return { outcome: 'PROMOTED', nextClassId: (sameArm ?? candidates[0]!).id };
}
