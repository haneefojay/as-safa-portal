import {
  CLASS_LEVELS,
  type ClassSubject,
  type SchoolClass,
  type TeachingAssignment,
} from '@asafa/shared';

/** One class and the subjects it offers in a session. */
export type ClassOffering = {
  schoolClass: SchoolClass;
  subjects: Pick<ClassSubject, 'subjectId' | 'name'>[];
};

export type GridCell =
  /** The class does not offer the subject. */
  | { kind: 'none' }
  /** Offered, nobody assigned: nobody can enter its scores. */
  | { kind: 'gap' }
  | { kind: 'assigned'; teacherId: string; teacherName: string; initials: string };

export type AssignmentGrid = {
  /** Columns: every subject any of the classes offers, in the order they first appear. */
  subjects: { subjectId: string; name: string }[];
  rows: { schoolClass: SchoolClass; cells: GridCell[]; gaps: number }[];
  gaps: number;
  /** Teachers on the grid, for the initials key. */
  teachers: { teacherId: string; teacherName: string; initials: string }[];
};

/** "Chinedu Okafor" → "CO". At most two letters: first and last name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts.at(-1)!.charAt(0) : '';
  return (first + last).toUpperCase();
}

/** School order: by level (Early Years first), then each class's order within it. */
export function bySchoolOrder(a: SchoolClass, b: SchoolClass): number {
  return (
    CLASS_LEVELS.indexOf(a.level) - CLASS_LEVELS.indexOf(b.level) ||
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name)
  );
}

/** Classes × subjects with each slot's teacher, for the Admin's "what is missing" check. */
export function buildAssignmentGrid(
  offerings: readonly ClassOffering[],
  assignments: readonly Pick<
    TeachingAssignment,
    'classId' | 'subjectId' | 'teacherId' | 'teacherName'
  >[],
): AssignmentGrid {
  const subjects = new Map<string, string>();
  for (const offering of offerings) {
    for (const subject of offering.subjects) {
      if (!subjects.has(subject.subjectId)) subjects.set(subject.subjectId, subject.name);
    }
  }
  const bySlot = new Map(assignments.map((a) => [`${a.classId}:${a.subjectId}`, a]));
  const teachers = new Map<string, AssignmentGrid['teachers'][number]>();
  let gaps = 0;

  const rows = offerings.map(({ schoolClass, subjects: offered }) => {
    const offeredIds = new Set(offered.map((s) => s.subjectId));
    let rowGaps = 0;
    const cells = [...subjects.keys()].map((subjectId): GridCell => {
      if (!offeredIds.has(subjectId)) return { kind: 'none' };
      const assignment = bySlot.get(`${schoolClass.id}:${subjectId}`);
      if (!assignment) {
        rowGaps += 1;
        return { kind: 'gap' };
      }
      const teacher = {
        teacherId: assignment.teacherId,
        teacherName: assignment.teacherName,
        initials: initials(assignment.teacherName),
      };
      teachers.set(teacher.teacherId, teacher);
      return { kind: 'assigned', ...teacher };
    });
    gaps += rowGaps;
    return { schoolClass, cells, gaps: rowGaps };
  });

  return {
    subjects: [...subjects].map(([subjectId, name]) => ({ subjectId, name })),
    rows,
    gaps,
    teachers: [...teachers.values()].sort((a, b) => a.teacherName.localeCompare(b.teacherName)),
  };
}
