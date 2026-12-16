/**
 * Withdrawn (deactivated) students stay on the system (records, past results) but are left off
 * the current-session lists teachers and Admins work from: the teacher's class list and student
 * counts, and the SS subject matrix. Matches `ResultsLookup.completion`, so "34 students" and
 * "28 of 34 complete" agree. Score sheets and report cards use `onTermRoster` instead, which also
 * keeps a withdrawn student on terms they already have a published report card for (Q30).
 *
 * Use inside an `Enrollment` where clause.
 */
export const notWithdrawn = { student: { status: { not: 'WITHDRAWN' as const } } };
