import {
  type DateRange,
  TERM_NAMES,
  type TermDates,
  type TermNumber,
  termDateProblems,
} from '@asafa/shared';

/**
 * The first problem with one term's new dates, checked against its session and the other terms
 * (the API applies the same shared rules). Null when the dates are fine.
 */
export function editedTermProblem(
  session: DateRange,
  terms: readonly TermDates[],
  edited: TermDates,
): string | null {
  const next = terms.map((term) => (term.number === edited.number ? edited : term));
  const editedName = TERM_NAMES[edited.number as TermNumber];
  for (const problem of termDateProblems(session, next)) {
    if (problem.number === edited.number) return problem.message;
    // Overlaps are reported on the later term; name the other one from the edited term's side.
    if (problem.message === `Overlaps ${editedName}.`) {
      return `Overlaps ${TERM_NAMES[problem.number as TermNumber]}.`;
    }
  }
  return null;
}
