import { DEFAULT_GRADE_BANDS } from '@asafa/shared';
import { computeClassResults, type ResultRecord } from '../results/class-results';
import { type ClassRoster } from '../results/results-scope';
import { toBroadsheet } from './broadsheet';

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENG = uuid(1);
const MTH = uuid(2);
const CHM = uuid(3);

const student = (n: number, subjectIds: string[], lastName: string) => ({
  enrollmentId: uuid(100 + n),
  studentId: uuid(200 + n),
  admissionNumber: `ASA/${n}`,
  firstName: 'Aisha',
  middleName: n === 1 ? 'Oluwaseun' : null,
  lastName,
  photoKey: null,
  subjectIds,
});

// SS-style class: Okafor does not offer Chemistry; Bello's Mathematics exam is not entered.
const roster: ClassRoster = {
  classId: uuid(9),
  className: 'SS1 A',
  level: 'SSS',
  sessionId: uuid(8),
  subjects: [
    { subjectId: ENG, name: 'English', sortOrder: 1 },
    { subjectId: MTH, name: 'Mathematics', sortOrder: 2 },
    { subjectId: CHM, name: 'Chemistry', sortOrder: 3 },
  ],
  students: [
    student(1, [ENG, MTH, CHM], 'Adeyemi'),
    student(2, [ENG, MTH, CHM], 'Bello'),
    student(3, [ENG, MTH], 'Okafor'),
  ],
};

const result = (
  n: number,
  subjectId: string,
  test1: number | 'ABS',
  test2: number | 'ABS',
  exam: number | null,
): ResultRecord => ({
  enrollmentId: uuid(100 + n),
  subjectId,
  test1: test1 === 'ABS' ? null : test1,
  test2: test2 === 'ABS' ? null : test2,
  exam,
  test1Absent: test1 === 'ABS',
  test2Absent: test2 === 'ABS',
  examAbsent: false,
});

const results = [
  result(1, ENG, 18, 17, 50), // 85
  result(1, MTH, 15, 'ABS', 45), // 60
  result(1, CHM, 10, 12, 40), // 62 → avg 69
  result(2, ENG, 12, 14, 30), // 56
  result(2, MTH, 10, 10, null), // incomplete
  result(2, CHM, 15, 15, 45), // 75
  result(3, ENG, 20, 20, 55), // 95
  result(3, MTH, 16, 14, 40), // 70 → avg 82.5 over two subjects
];

const computed = computeClassResults(roster, results, DEFAULT_GRADE_BANDS);
const build = (detail: 'totals' | 'components' = 'totals') =>
  toBroadsheet({
    schoolName: 'As-Safa Academy',
    term: { id: uuid(7), name: 'First Term', sessionName: '2026/2027' },
    roster,
    computed,
    detail,
    published: false,
  });

describe('toBroadsheet', () => {
  it('has one column per class subject and one row per student, in roster order', () => {
    const sheet = build();
    expect(sheet.subjects.map((s) => s.name)).toEqual(['English', 'Mathematics', 'Chemistry']);
    expect(sheet.students.map((s) => s.surname)).toEqual(['Adeyemi', 'Bello', 'Okafor']);
    expect(sheet.students[0]?.otherNames).toBe('Aisha Oluwaseun');
  });

  it('leaves a subject a student does not offer empty, and out of their average', () => {
    const okafor = build().students[2]!;
    expect(okafor.cells[2]).toBeNull();
    expect(okafor.subjectsOffered).toBe(2);
    expect(okafor.average).toBe(82.5);
    expect(okafor.totalObtained).toBe(165);
  });

  it('shows an incomplete subject without a total and leaves the student unranked', () => {
    const bello = build().students[1]!;
    expect(bello.cells[1]).toEqual({ total: null, grade: null, components: null });
    expect(bello.complete).toBe(false);
    expect(bello.position).toBeNull();
  });

  it('ranks complete students by average', () => {
    const sheet = build();
    expect(sheet.students.map((s) => s.position)).toEqual([2, null, 1]);
    // Class average: mean of every student's average, Bello's from complete subjects (65.5).
    expect(sheet.students[1]?.average).toBe(65.5);
    expect(sheet.summary).toEqual({ students: 3, ranked: 2, classAverage: 72.33 });
  });

  it('gives each subject its class average, highest and lowest complete total', () => {
    const [english, maths, chemistry] = build().subjects;
    expect(english).toMatchObject({ classAverage: 78.67, highest: 95, lowest: 56, offeredBy: 3 });
    expect(maths).toMatchObject({ classAverage: 65, highest: 70, lowest: 60, offeredBy: 3 });
    expect(chemistry).toMatchObject({ highest: 75, lowest: 62, offeredBy: 2 });
  });

  it('includes Test 1, Test 2 and Exam only with detail=components', () => {
    expect(build().students[0]?.cells[1]?.components).toBeNull();
    expect(build('components').students[0]?.cells[1]).toEqual({
      total: 60,
      grade: 'C',
      components: { test1: 15, test2: 'ABS', exam: 45 },
    });
  });
});
