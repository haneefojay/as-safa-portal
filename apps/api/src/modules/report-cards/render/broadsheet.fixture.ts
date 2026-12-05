import { type Broadsheet, computeTotal, DEFAULT_GRADE_BANDS, gradeFor } from '@asafa/shared';

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const NAMES = [
  'Mathematics',
  'English Language',
  'Basic Science',
  'Basic Technology',
  'Social Studies',
  'Civic Education',
  'Islamic Religious Studies',
  'Yoruba',
  'Computer Studies',
  'Agricultural Science',
  'Cultural and Creative Arts',
  'Physical and Health Education',
  'French',
  'Arabic',
  'Home Economics',
  'Business Studies',
  'Security Education',
  'Music',
  'Literature in English',
  'Fine Art',
];

/**
 * A fictional broadsheet for renderer tests (no real students). Every 7th student does not offer
 * the second subject (SS-style empty cell); student 3 is absent for one Test 2.
 */
export function buildBroadsheetFixture(
  subjectCount: number,
  studentCount: number,
  detail: Broadsheet['detail'] = 'totals',
): Broadsheet {
  const subjects = Array.from({ length: subjectCount }, (_, i) => ({
    subjectId: uuid(100 + i),
    name: NAMES[i] ?? `Subject ${i + 1}`,
    classAverage: 58.25,
    highest: 95,
    lowest: 31,
    offeredBy: studentCount,
  }));
  const students = Array.from({ length: studentCount }, (_, n) => {
    const cells = subjects.map((_, s) => {
      if (s === 1 && n % 7 === 0) return null;
      const scores = {
        test1: 8 + ((n + s) % 12),
        test2: n === 3 && s === 0 ? ('ABS' as const) : 9 + ((n * 3 + s) % 11),
        exam: 25 + ((n * 7 + s * 5) % 35),
      };
      const total = computeTotal(scores);
      return {
        total,
        grade: gradeFor(total, DEFAULT_GRADE_BANDS)?.grade ?? null,
        components: detail === 'components' ? scores : null,
      };
    });
    const totals = cells.flatMap((c) => (c?.total == null ? [] : [c.total]));
    const totalObtained = totals.reduce((a, b) => a + b, 0);
    return {
      enrollmentId: uuid(1000 + n),
      admissionNumber: `ASA/2023/${String(100 + n).padStart(4, '0')}`,
      surname: `Adeyemi${n}`,
      otherNames: 'Oluwaseun Kehinde',
      cells,
      subjectsOffered: totals.length,
      subjectsComplete: totals.length,
      totalObtained,
      average: Math.round((totalObtained / totals.length) * 100) / 100,
      position: n + 1,
      complete: true,
    };
  });
  return {
    school: { name: 'As-Safa Academy' },
    class: { id: uuid(2), name: 'SS2 A', level: 'SSS' },
    term: { id: uuid(1), name: 'First Term', sessionName: '2026/2027' },
    detail,
    published: true,
    subjects,
    students,
    summary: { students: studentCount, ranked: studentCount, classAverage: 61.4 },
  };
}
