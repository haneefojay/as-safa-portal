import type { Broadsheet, BroadsheetCell, GradeBandInput } from '@asafa/shared';

/** SS1 broadsheet fixtures (no real students): Mathematics, English, Agricultural Science. */
export const SS1_CLASS_ID = '5b2f8e1a-7c3d-4e9f-a1b2-c3d4e5f6a7b8';
export const FIRST_TERM_ID = '9e8d7c6b-5a4f-4e3d-b2c1-a0b9c8d7e6f5';

const cell = (total: number | null, grade: string | null): BroadsheetCell => ({
  total,
  grade,
  components: null,
});

/** A complete cell with components; ABS counts as 0 in the total (Q13). */
const withComponents = (
  test1: number | 'ABS',
  test2: number | 'ABS',
  exam: number | 'ABS',
  grade: string,
): BroadsheetCell => {
  const total = [test1, test2, exam].reduce<number>((sum, v) => sum + (v === 'ABS' ? 0 : v), 0);
  return { total, grade, components: { test1, test2, exam } };
};

export const DEFAULT_BANDS: GradeBandInput[] = [
  { minScore: 70, maxScore: 100, grade: 'A', remark: 'Excellent' },
  { minScore: 60, maxScore: 69, grade: 'B', remark: 'Very Good' },
  { minScore: 50, maxScore: 59, grade: 'C', remark: 'Good' },
  { minScore: 45, maxScore: 49, grade: 'D', remark: 'Fair' },
  { minScore: 40, maxScore: 44, grade: 'E', remark: 'Pass' },
  { minScore: 0, maxScore: 39, grade: 'F', remark: 'Fail' },
];

export function ss1Broadsheet(detail: 'totals' | 'components' = 'totals'): Broadsheet {
  const totals = detail === 'totals';
  return {
    school: { name: 'As-Safa Academy' },
    class: { id: SS1_CLASS_ID, name: 'SS1', level: 'SSS' },
    term: { id: FIRST_TERM_ID, name: 'First Term', sessionName: '2026/2027' },
    detail,
    published: false,
    subjects: [
      {
        subjectId: '11111111-1111-4111-8111-111111111111',
        name: 'Mathematics',
        classAverage: 61.5,
        highest: 88,
        lowest: 35,
        offeredBy: 4,
      },
      {
        subjectId: '22222222-2222-4222-8222-222222222222',
        name: 'English Language',
        classAverage: 64.33,
        highest: 72,
        lowest: 55,
        offeredBy: 4,
      },
      {
        subjectId: '33333333-3333-4333-8333-333333333333',
        name: 'Agricultural Science',
        classAverage: 58,
        highest: 58,
        lowest: 58,
        offeredBy: 1,
      },
    ],
    students: [
      {
        enrollmentId: 'aaaaaaaa-0000-4000-8000-000000000001',
        admissionNumber: 'ASA/2026/101',
        surname: 'Okafor',
        otherNames: 'Chidinma Grace',
        cells: [
          totals ? cell(88, 'A') : withComponents(18, 17, 53, 'A'),
          totals ? cell(72, 'A') : withComponents(15, 'ABS', 57, 'A'),
          null,
        ],
        subjectsOffered: 2,
        subjectsComplete: 2,
        totalObtained: 160,
        average: 80,
        position: 1,
        complete: true,
      },
      {
        enrollmentId: 'aaaaaaaa-0000-4000-8000-000000000002',
        admissionNumber: 'ASA/2026/102',
        surname: 'Bello',
        otherNames: 'Aisha',
        cells: [
          totals ? cell(35, 'F') : withComponents(8, 7, 20, 'F'),
          totals ? cell(66, 'B') : withComponents(14, 12, 40, 'B'),
          totals ? cell(58, 'C') : withComponents(12, 11, 35, 'C'),
        ],
        subjectsOffered: 3,
        subjectsComplete: 3,
        totalObtained: 159,
        average: 53,
        position: 2,
        complete: true,
      },
      {
        enrollmentId: 'aaaaaaaa-0000-4000-8000-000000000003',
        admissionNumber: 'ASA/2026/103',
        surname: 'Adeyemi',
        otherNames: 'Tobi',
        cells: [
          totals ? cell(70, 'A') : withComponents(16, 14, 40, 'A'),
          totals ? cell(36, 'F') : withComponents(9, 7, 20, 'F'),
          null,
        ],
        subjectsOffered: 2,
        subjectsComplete: 2,
        totalObtained: 106,
        average: 53,
        position: 2,
        complete: true,
      },
      {
        enrollmentId: 'aaaaaaaa-0000-4000-8000-000000000004',
        admissionNumber: 'ASA/2026/104',
        surname: 'Musa',
        otherNames: 'Ibrahim',
        cells: [
          totals ? cell(53, 'C') : withComponents(10, 13, 30, 'C'),
          {
            total: null,
            grade: null,
            components: totals ? null : { test1: 12, test2: null, exam: null },
          },
          null,
        ],
        subjectsOffered: 2,
        subjectsComplete: 1,
        totalObtained: 53,
        average: 53,
        position: null,
        complete: false,
      },
    ],
    summary: { students: 4, ranked: 3, classAverage: 62 },
  };
}
