import type { MyAssignments, MyClassTeacher } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { completionText, groupTeacherClasses, isComplete } from './teacher-classes';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function assignment(
  classN: number,
  className: string,
  subjectN: number,
  subjectName: string,
  completion: { entered: number; total: number } | null = { entered: 0, total: 30 },
): MyAssignments['items'][number] {
  return {
    id: id(100 + classN * 10 + subjectN),
    classId: id(classN),
    className,
    classLevel: 'JSS',
    subjectId: id(50 + subjectN),
    subjectName,
    studentCount: 30,
    completion,
  };
}

const lead = (classN: number, className: string): MyClassTeacher['items'][number] => ({
  classId: id(classN),
  className,
  classLevel: 'JSS',
  studentCount: 32,
});

describe('groupTeacherClasses', () => {
  it('gives one card per class, with every subject taught there', () => {
    const classes = groupTeacherClasses(
      [assignment(1, 'JSS1', 1, 'Mathematics'), assignment(1, 'JSS1', 2, 'Basic Science')],
      [],
    );
    expect(classes).toEqual([
      expect.objectContaining({
        className: 'JSS1',
        isClassTeacher: false,
        studentCount: null,
        subjects: [
          expect.objectContaining({ subjectName: 'Mathematics' }),
          expect.objectContaining({ subjectName: 'Basic Science' }),
        ],
      }),
    ]);
  });

  it('a class they lead and teach in is one card, marked class teacher', () => {
    const classes = groupTeacherClasses(
      [assignment(2, 'JSS2', 1, 'Mathematics')],
      [lead(2, 'JSS2')],
    );
    expect(classes).toHaveLength(1);
    expect(classes[0]).toMatchObject({ isClassTeacher: true, studentCount: 32 });
    expect(classes[0]!.subjects).toHaveLength(1);
  });

  it('lists classes they lead first, even with no subjects there', () => {
    const classes = groupTeacherClasses(
      [assignment(1, 'JSS1', 1, 'Mathematics'), assignment(3, 'JSS3', 1, 'Mathematics')],
      [lead(2, 'JSS2')],
    );
    expect(classes.map((c) => c.className)).toEqual(['JSS2', 'JSS1', 'JSS3']);
    expect(classes[0]!.subjects).toEqual([]);
  });

  it('is empty for a teacher with no classes', () => {
    expect(groupTeacherClasses([], [])).toEqual([]);
  });
});

describe('completion', () => {
  it('describes progress and knows when a sheet is complete', () => {
    expect(completionText(null)).toBeNull();
    expect(completionText({ entered: 0, total: 0 })).toBe('No students');
    expect(completionText({ entered: 28, total: 34 })).toBe('28 of 34 complete');
    expect(isComplete({ entered: 34, total: 34 })).toBe(true);
    expect(isComplete({ entered: 0, total: 0 })).toBe(false);
    expect(isComplete(null)).toBe(false);
  });
});
