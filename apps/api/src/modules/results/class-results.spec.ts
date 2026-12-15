import { DEFAULT_GRADE_BANDS } from '@asafa/shared';
import { classCompleteness, computeClassResults, type ResultRecord } from './class-results';
import { type ClassRoster } from './results-scope';

const student = (enrollmentId: string, subjectIds: string[]) => ({
  enrollmentId,
  studentId: `s-${enrollmentId}`,
  admissionNumber: enrollmentId.toUpperCase(),
  firstName: 'F',
  middleName: null,
  lastName: enrollmentId,
  photoKey: null,
  subjectIds,
});

const roster = (students: ReturnType<typeof student>[]): ClassRoster => ({
  classId: 'c',
  className: 'SS1',
  level: 'SSS',
  sessionId: 's',
  subjects: [
    { subjectId: 'eng', name: 'English', sortOrder: 1 },
    { subjectId: 'mth', name: 'Mathematics', sortOrder: 2 },
    { subjectId: 'chm', name: 'Chemistry', sortOrder: 3 },
  ],
  students,
});

const scored = (
  enrollmentId: string,
  subjectId: string,
  test1: number,
  test2: number,
  exam: number,
): ResultRecord => ({
  enrollmentId,
  subjectId,
  test1,
  test2,
  exam,
  test1Absent: false,
  test2Absent: false,
  examAbsent: false,
});

describe('computeClassResults', () => {
  it('computes totals, grades, averages and competition positions with ties', () => {
    const r = roster([
      student('a', ['eng', 'mth']),
      student('b', ['eng', 'mth']),
      student('c', ['eng', 'mth']),
      student('d', ['eng', 'mth']),
    ]);
    const results = [
      scored('a', 'eng', 20, 20, 50), // 90
      scored('a', 'mth', 20, 20, 50), // 90 → avg 90
      scored('b', 'eng', 15, 15, 50), // 80
      scored('b', 'mth', 15, 15, 40), // 70 → avg 75
      scored('c', 'eng', 15, 15, 40), // 70
      scored('c', 'mth', 15, 15, 50), // 80 → avg 75
      scored('d', 'eng', 10, 10, 20), // 40
      scored('d', 'mth', 10, 10, 19), // 39 → avg 39.5
    ];
    const out = computeClassResults(r, results, DEFAULT_GRADE_BANDS);
    const pos = ['a', 'b', 'c', 'd'].map((id) => out.students.get(id)?.position);
    expect(pos).toEqual([1, 2, 2, 4]);
    expect(out.students.get('d')).toMatchObject({
      average: 39.5,
      totalObtained: 79,
      allComplete: true,
    });
    expect(out.students.get('d')?.subjects.map((s) => s.grade)).toEqual(['E', 'F']);
    expect(out.subjectAverages.get('eng')).toBe(70);
    expect(out.subjectAverages.get('mth')).toBe(69.75);
    expect(out.subjectAverages.get('chm')).toBeNull();
    expect(out.rankedCount).toBe(4);
  });

  it('ranks each subject among the students offering it who are complete, with ties', () => {
    const r = roster([
      student('a', ['eng', 'chm']),
      student('b', ['eng', 'chm']),
      student('c', ['eng']),
      student('d', ['eng', 'chm']),
    ]);
    const out = computeClassResults(
      r,
      [
        scored('a', 'eng', 15, 15, 40), // 70
        scored('b', 'eng', 20, 20, 50), // 90
        scored('c', 'eng', 15, 15, 40), // 70
        { ...scored('d', 'eng', 20, 20, 60), exam: null }, // incomplete
        scored('a', 'chm', 10, 10, 30), // 50
        scored('b', 'chm', 5, 5, 20), // 30
      ],
      DEFAULT_GRADE_BANDS,
    );
    const at = (id: string, subjectId: string) =>
      out.students.get(id)?.subjects.find((s) => s.subjectId === subjectId)?.position;
    expect(['a', 'b', 'c', 'd'].map((id) => at(id, 'eng'))).toEqual([2, 1, 2, null]);
    expect(['a', 'b', 'd'].map((id) => at(id, 'chm'))).toEqual([1, 2, null]);
  });

  it('leaves incomplete students unranked, with an average of their complete subjects only', () => {
    const r = roster([student('a', ['eng', 'mth']), student('b', ['eng', 'mth'])]);
    const out = computeClassResults(
      r,
      [
        scored('a', 'eng', 10, 10, 30),
        scored('a', 'mth', 10, 10, 40),
        scored('b', 'eng', 20, 20, 60),
        { ...scored('b', 'mth', 20, 20, 0), exam: null },
      ],
      DEFAULT_GRADE_BANDS,
    );
    expect(out.students.get('a')?.position).toBe(1);
    const b = out.students.get('b');
    expect(b).toMatchObject({
      position: null,
      allComplete: false,
      average: 100,
      completeSubjects: 1,
      offeredSubjects: 2,
      missingSubjects: ['Mathematics'],
    });
    expect(b?.subjects[1]).toMatchObject({
      total: null,
      partialTotal: 40,
      complete: false,
      grade: null,
    });
    expect(out.rankedCount).toBe(1);
  });

  it('counts ABS as 0, complete, and grades it', () => {
    const r = roster([student('a', ['eng'])]);
    const out = computeClassResults(
      r,
      [
        {
          enrollmentId: 'a',
          subjectId: 'eng',
          test1: null,
          test2: 15,
          exam: 40,
          test1Absent: true,
          test2Absent: false,
          examAbsent: false,
        },
      ],
      DEFAULT_GRADE_BANDS,
    );
    expect(out.students.get('a')?.subjects[0]).toMatchObject({
      scores: { test1: 'ABS', test2: 15, exam: 40 },
      total: 55,
      grade: 'D',
      complete: true,
    });
    expect(out.students.get('a')?.position).toBe(1);
  });

  it('handles SS students offering different subjects (average over their own subjects)', () => {
    const r = roster([student('a', ['eng', 'chm']), student('b', ['eng'])]);
    const out = computeClassResults(
      r,
      [
        scored('a', 'eng', 10, 10, 40),
        scored('a', 'chm', 20, 20, 60),
        scored('b', 'eng', 15, 15, 45),
      ],
      DEFAULT_GRADE_BANDS,
    );
    expect(out.students.get('a')).toMatchObject({ average: 80, position: 1, offeredSubjects: 2 });
    expect(out.students.get('b')).toMatchObject({ average: 75, position: 2, offeredSubjects: 1 });
    expect(out.subjectAverages.get('chm')).toBe(100);
  });

  it('never ranks a student offering no subjects, and handles an empty class', () => {
    const out = computeClassResults(roster([student('a', [])]), [], DEFAULT_GRADE_BANDS);
    expect(out.students.get('a')).toMatchObject({
      allComplete: false,
      average: null,
      position: null,
    });
    expect(computeClassResults(roster([]), [], DEFAULT_GRADE_BANDS).rankedCount).toBe(0);
  });

  it('ignores results for subjects a student does not offer', () => {
    const r = roster([student('a', ['eng'])]);
    const out = computeClassResults(
      r,
      [scored('a', 'eng', 1, 1, 1), scored('a', 'mth', 20, 20, 60)],
      DEFAULT_GRADE_BANDS,
    );
    expect(out.students.get('a')?.subjects).toHaveLength(1);
    expect(out.subjectAverages.get('mth')).toBeNull();
  });
});

describe('classCompleteness', () => {
  const r = roster([student('a', ['eng']), student('b', ['eng'])]);

  it('is ready only when every subject, comment, and conduct and attendance row is complete', () => {
    const computed = computeClassResults(
      r,
      [scored('a', 'eng', 1, 1, 1), scored('b', 'eng', 1, 1, 1)],
      DEFAULT_GRADE_BANDS,
    );
    const both = new Set(['a', 'b']);
    const partial = classCompleteness(computed, new Set(['a']), true, new Set(['b']));
    expect(partial).toMatchObject({
      ready: false,
      started: true,
      scores: { complete: 2, total: 2, percent: 100 },
      comments: { complete: 1, total: 2, percent: 50 },
      conduct: { complete: 1, total: 2, percent: 50 },
    });
    expect(partial.students.get('b')).toEqual({
      complete: false,
      missingSubjects: [],
      missingComment: true,
      missingConduct: false,
    });
    expect(partial.students.get('a')).toMatchObject({ missingConduct: true, complete: false });
    expect(classCompleteness(computed, both, true, new Set(['a'])).ready).toBe(false);
    expect(classCompleteness(computed, both, true, both).ready).toBe(true);
  });

  it('lists missing subjects, rounds percent down, and is never ready for an empty class', () => {
    const three = roster([student('a', ['eng', 'mth', 'chm'])]);
    const computed = computeClassResults(three, [scored('a', 'eng', 1, 1, 1)], DEFAULT_GRADE_BANDS);
    const out = classCompleteness(computed, new Set(), true, new Set());
    expect(out.scores).toEqual({ complete: 1, total: 3, percent: 33 });
    expect(out.students.get('a')?.missingSubjects).toEqual(['Mathematics', 'Chemistry']);
    const empty = classCompleteness(
      computeClassResults(roster([]), [], DEFAULT_GRADE_BANDS),
      new Set(),
      false,
      new Set(),
    );
    expect(empty).toMatchObject({ ready: false, started: false, scores: { percent: 0 } });
  });
});
