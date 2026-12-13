import { type PublishSmsReason, type ReportCard, type ReportCardSubject } from '@asafa/shared';

/** The values a student's own card prints for one subject (ADR-0020 §2). */
const SUBJECT_FIELDS = [
  'test1',
  'test2',
  'exam',
  'total',
  'grade',
] as const satisfies readonly (keyof ReportCardSubject)[];

function ownResultsDiffer(previous: ReportCard, next: ReportCard): boolean {
  if (previous.subjects.length !== next.subjects.length) return true;
  const before = new Map(previous.subjects.map((s) => [s.subjectId, s]));
  for (const subject of next.subjects) {
    const old = before.get(subject.subjectId);
    if (!old) return true;
    if (SUBJECT_FIELDS.some((field) => old[field] !== subject[field])) return true;
  }
  const traits = new Map(previous.affective.map((t) => [t.key, t.value]));
  if (next.affective.some((t) => (traits.get(t.key) ?? null) !== t.value)) return true;
  return (
    previous.summary.average !== next.summary.average ||
    previous.summary.complete !== next.summary.complete ||
    previous.attendance.present !== next.attendance.present ||
    previous.attendance.opened !== next.attendance.opened ||
    previous.comments.classTeacher !== next.comments.classTeacher ||
    previous.comments.head !== next.comments.head
  );
}

/** Any position on the card: in class, or in a subject. */
function positionsDiffer(previous: ReportCard, next: ReportCard): boolean {
  if (previous.summary.position !== next.summary.position) return true;
  const before = new Map(previous.subjects.map((s) => [s.subjectId, s.position]));
  return next.subjects.some((s) => (before.get(s.subjectId) ?? null) !== s.position);
}

/**
 * ADR-0020 §2: which students' results changed between two published versions, and why.
 * `RESULTS`: any value printed for that student alone (subjects, components, total, grade,
 * average, complete, affective domain, attendance, comments). `POSITION`: only a position moved,
 * in class or in a subject (null on both sides when `reportCard.showPosition` is off). Class
 * averages, out-of, grade key, school, signatures, show flags and times are not compared: they
 * move for the whole class.
 *
 * Students only in `next` (new since the previous version) or only in `previous` are not
 * listed: the never-texted rule covers the first, and the second get no card.
 */
export function changedReportCards(
  previous: ReadonlyMap<string, ReportCard>,
  next: ReadonlyMap<string, ReportCard>,
): Map<string, PublishSmsReason> {
  const changed = new Map<string, PublishSmsReason>();
  for (const [enrollmentId, card] of next) {
    const old = previous.get(enrollmentId);
    if (!old) continue;
    if (ownResultsDiffer(old, card)) changed.set(enrollmentId, 'RESULTS');
    else if (positionsDiffer(old, card)) changed.set(enrollmentId, 'POSITION');
  }
  return changed;
}
