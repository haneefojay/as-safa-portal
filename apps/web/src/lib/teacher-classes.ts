import type { ClassLevel, MyAssignments, MyClassTeacher } from '@asafa/shared';

export type TeacherSubject = {
  subjectId: string;
  subjectName: string;
  studentCount: number;
  completion: { entered: number; total: number } | null;
};

/** One class the teacher works with this session: as class teacher, subject teacher, or both. */
export type TeacherClass = {
  classId: string;
  className: string;
  classLevel: ClassLevel;
  isClassTeacher: boolean;
  /** Students in the class (not withdrawn); known when they are its class teacher. */
  studentCount: number | null;
  subjects: TeacherSubject[];
};

/**
 * Merges the teacher's class-teacher roles and subject assignments into one entry per class:
 * classes they lead first, then the rest, each group in the order the API gives (the school's
 * class order).
 */
export function groupTeacherClasses(
  assignments: MyAssignments['items'],
  classTeacher: MyClassTeacher['items'],
): TeacherClass[] {
  const byClass = new Map<string, TeacherClass>();
  for (const item of classTeacher) {
    byClass.set(item.classId, {
      classId: item.classId,
      className: item.className,
      classLevel: item.classLevel,
      isClassTeacher: true,
      studentCount: item.studentCount,
      subjects: [],
    });
  }
  for (const item of assignments) {
    let entry = byClass.get(item.classId);
    if (!entry) {
      entry = {
        classId: item.classId,
        className: item.className,
        classLevel: item.classLevel,
        isClassTeacher: false,
        studentCount: null,
        subjects: [],
      };
      byClass.set(item.classId, entry);
    }
    entry.subjects.push({
      subjectId: item.subjectId,
      subjectName: item.subjectName,
      studentCount: item.studentCount,
      completion: item.completion,
    });
  }
  const all = [...byClass.values()];
  return [...all.filter((c) => c.isClassTeacher), ...all.filter((c) => !c.isClassTeacher)];
}

/** "28 of 34 complete", "No students", or null before scores are tracked (no active term). */
export function completionText(
  completion: { entered: number; total: number } | null,
): string | null {
  if (!completion) return null;
  if (completion.total === 0) return 'No students';
  return `${completion.entered} of ${completion.total} complete`;
}

export function isComplete(completion: { entered: number; total: number } | null): boolean {
  return completion !== null && completion.total > 0 && completion.entered === completion.total;
}

export function studentCount(count: number): string {
  return `${count} ${count === 1 ? 'student' : 'students'}`;
}
