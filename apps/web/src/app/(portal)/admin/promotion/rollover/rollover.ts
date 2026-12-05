import type {
  CopyAssignmentsResponse,
  RolloverPreview,
  RolloverStudent,
  SessionSummary,
} from '@asafa/shared';

/** FE-7.2 helpers: pure, so the screen stays thin and these are unit tested. */

/** Sessions the rollover can go into: those starting after the source, nearest first (BE-7.2). */
export function targetSessions(
  sessions: readonly SessionSummary[],
  from: SessionSummary,
): SessionSummary[] {
  return sessions
    .filter((s) => s.id !== from.id && s.startDate > from.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export type MissingClass = {
  className: string;
  classId: string | null;
  students: RolloverStudent[];
};

/** Students without a decision, grouped by class (in the order the API listed them). */
export function missingByClass(
  missing: readonly RolloverStudent[],
  classIdByName: ReadonlyMap<string, string>,
): MissingClass[] {
  const groups = new Map<string, MissingClass>();
  for (const student of missing) {
    const group = groups.get(student.className) ?? {
      className: student.className,
      classId: classIdByName.get(student.className) ?? null,
      students: [],
    };
    group.students.push(student);
    groups.set(student.className, group);
  }
  return [...groups.values()];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Students the rollover would place in a class next session. */
export function placedCount(preview: RolloverPreview): number {
  return preview.nextClasses.reduce((sum, c) => sum + c.total, 0);
}

/** The confirm dialog's consequence, with real numbers. */
export function applySummary(preview: RolloverPreview): string {
  const parts = [
    `move ${plural(placedCount(preview), 'student', 'students')} into ${preview.toSessionName}`,
  ];
  if (preview.graduated > 0) parts.push(`mark ${preview.graduated} as graduated`);
  if (preview.withdrawn > 0) {
    parts.push(`mark ${preview.withdrawn} as withdrawn (their logins are revoked)`);
  }
  const last = parts.pop()!;
  const sentence = parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
  return `This will ${sentence}. ${preview.fromSessionName} classes are closed but their results stay viewable. This cannot be undone.`;
}

export const SKIP_REASON_LABELS: Record<
  CopyAssignmentsResponse['skipped'][number]['reason'],
  string
> = {
  TEACHER_LEFT: 'The teacher has left.',
  CLASS_INACTIVE: 'The class is deactivated.',
  SUBJECT_NOT_IN_CLASS:
    'The subject is not in the class for the new session yet. Copy class subjects first.',
  ALREADY_ASSIGNED: 'A teacher is already assigned in the new session.',
};

/** "JSS2 A, Mathematics (Mr Adebayo Okon)" or "JSS2 A class teacher (Mrs Ngozi Eze)". */
export function skippedLabel(row: CopyAssignmentsResponse['skipped'][number]): string {
  const what =
    row.kind === 'CLASS_TEACHER'
      ? `${row.className} class teacher`
      : `${row.className}, ${row.subjectName ?? 'subject'}`;
  return `${what} (${row.teacherName})`;
}
