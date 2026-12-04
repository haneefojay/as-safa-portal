/**
 * Academic structure rules shared by the API and the web forms (BE-2, ADR-0008).
 * Pure functions only.
 */

export const TERM_NUMBERS = [1, 2, 3] as const;
export type TermNumber = (typeof TERM_NUMBERS)[number];

/** Terms are always First, Second and Third (AGENTS.md). */
export const TERM_NAMES: Record<TermNumber, string> = {
  1: 'First Term',
  2: 'Second Term',
  3: 'Third Term',
};

export const CLASS_LEVELS = ['EARLY_YEARS', 'PRIMARY', 'JSS', 'SSS'] as const;
export type ClassLevel = (typeof CLASS_LEVELS)[number];

export const CLASS_LEVEL_LABELS: Record<ClassLevel, string> = {
  EARLY_YEARS: 'Early Years',
  PRIMARY: 'Primary',
  JSS: 'Junior Secondary',
  SSS: 'Senior Secondary',
};

/** Only SS classes choose subjects; every other class offers all its subjects (ADR-0008). */
export function isSubjectSelectionLevel(level: ClassLevel): boolean {
  return level === 'SSS';
}

const SESSION_NAME = /^(\d{4})\/(\d{4})$/;

/** `YYYY/YYYY` with consecutive years, e.g. `2026/2027`. */
export function isValidSessionName(value: string): boolean {
  const match = SESSION_NAME.exec(value);
  if (!match) return false;
  return Number(match[2]) === Number(match[1]) + 1;
}

/** An inclusive range of `YYYY-MM-DD` dates. ISO strings compare correctly as text. */
export interface DateRange {
  startDate: string;
  endDate: string;
}

export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function rangeInside(inner: DateRange, outer: DateRange): boolean {
  return inner.startDate >= outer.startDate && inner.endDate <= outer.endDate;
}

export interface TermDates {
  number: number;
  startDate: string | null;
  endDate: string | null;
  nextTermBegins: string | null;
}

/**
 * Problems with a session's term dates, as messages keyed by term number. Rules: start
 * before end, inside the session, no two terms overlapping, next term begins after the term
 * ends. Terms with missing dates are skipped (they are filled in later).
 */
export function termDateProblems(
  session: DateRange,
  terms: readonly TermDates[],
): { number: number; message: string }[] {
  const problems: { number: number; message: string }[] = [];
  const dated = terms.filter(
    (term): term is TermDates & DateRange => term.startDate !== null && term.endDate !== null,
  );
  for (const term of terms) {
    if ((term.startDate === null) !== (term.endDate === null)) {
      problems.push({ number: term.number, message: 'Enter both the start and end dates.' });
    }
  }
  for (const term of dated) {
    if (term.startDate > term.endDate) {
      problems.push({ number: term.number, message: 'The term must start before it ends.' });
    } else if (!rangeInside(term, session)) {
      problems.push({ number: term.number, message: 'Term dates must be inside the session.' });
    }
    if (term.nextTermBegins !== null && term.nextTermBegins <= term.endDate) {
      problems.push({
        number: term.number,
        message: 'Next term must begin after this term ends.',
      });
    }
  }
  for (let i = 0; i < dated.length; i += 1) {
    for (let j = i + 1; j < dated.length; j += 1) {
      const a = dated[i]!;
      const b = dated[j]!;
      if (rangesOverlap(a, b)) {
        problems.push({
          number: b.number,
          message: `Overlaps ${TERM_NAMES[a.number as TermNumber]}.`,
        });
      }
    }
  }
  return problems;
}

export interface SubjectGroupRule {
  id: string;
  name: string;
  subjectIds: readonly string[];
}

/** Groups where more than one subject is chosen (a hard error, Q3). */
export function subjectGroupConflicts(
  chosen: readonly string[],
  groups: readonly SubjectGroupRule[],
): SubjectGroupRule[] {
  const set = new Set(chosen);
  return groups.filter((group) => group.subjectIds.filter((id) => set.has(id)).length > 1);
}

/** Groups where no subject is chosen (a warning, not an error, Q3). */
export function subjectGroupsWithNone(
  chosen: readonly string[],
  groups: readonly SubjectGroupRule[],
): SubjectGroupRule[] {
  const set = new Set(chosen);
  return groups.filter((group) => !group.subjectIds.some((id) => set.has(id)));
}
