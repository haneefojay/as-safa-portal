import { DEFAULT_GRADE_BANDS, SETTING_DEFAULTS } from '@asafa/shared';
import { computeClassResults, type ResultRecord } from '../results/class-results';
import { type ClassRoster } from '../results/results-scope';
import { toReportCard } from './report-card.service';

const E = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const S = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;

const roster: ClassRoster = {
  classId: '20000000-0000-4000-8000-000000000001',
  className: 'JSS2 A',
  level: 'JSS',
  sessionId: 'session',
  subjects: [
    { subjectId: S(1), name: 'English Language', sortOrder: 1 },
    { subjectId: S(2), name: 'Mathematics', sortOrder: 2 },
  ],
  students: [1, 2, 3].map((n) => ({
    enrollmentId: E(n),
    studentId: `student-${n}`,
    admissionNumber: `ASA/2024/00${n}`,
    firstName: 'Aisha',
    middleName: n === 1 ? 'Oluwaseun' : null,
    lastName: `Bello${n}`,
    subjectIds: [S(1), S(2)],
  })),
};

const r = (
  e: number,
  s: number,
  t1: number | 'ABS',
  t2: number,
  exam: number | null,
): ResultRecord => ({
  enrollmentId: E(e),
  subjectId: S(s),
  test1: t1 === 'ABS' ? null : t1,
  test2: t2,
  exam,
  test1Absent: t1 === 'ABS',
  test2Absent: false,
  examAbsent: false,
});

const results = [
  r(1, 1, 18, 17, 50), // 85
  r(1, 2, 'ABS', 15, 45), // 60
  r(2, 1, 15, 15, 45), // 75
  r(2, 2, 15, 15, 40), // 70 → 72.5, same as 1
  r(3, 1, 10, 10, null), // incomplete
  r(3, 2, 10, 10, 30),
];

const term = {
  id: '30000000-0000-4000-8000-000000000001',
  name: 'First Term',
  number: 1,
  sessionId: 'session',
  sessionName: '2026/2027',
  isActive: true,
  nextTermBegins: new Date('2027-01-04T00:00:00Z'),
};

const school = {
  name: 'As-Safa Academy',
  motto: null,
  address: 'Agbara-Igbesa',
  phone: null,
  logoUrl: null,
};

const build = (settings = SETTING_DEFAULTS, enrollment = 1) => {
  const computed = computeClassResults(roster, results, DEFAULT_GRADE_BANDS);
  return toReportCard(
    {
      term,
      roster,
      computed,
      bands: DEFAULT_GRADE_BANDS,
      settings,
      school,
      comments: new Map([
        [E(1), { classTeacherComment: 'Neat work.', principalComment: 'Well done.' }],
      ]),
      generatedAt: new Date('2026-12-10T09:00:00Z'),
    },
    roster.students[enrollment - 1]!,
  );
};

describe('toReportCard', () => {
  it('builds the full view model with ties, ABS and the class averages', () => {
    expect(build()).toEqual({
      schemaVersion: 1,
      status: 'DRAFT',
      school,
      term: {
        id: term.id,
        name: 'First Term',
        sessionName: '2026/2027',
        nextTermBegins: '2027-01-04',
      },
      class: { id: roster.classId, name: 'JSS2 A', level: 'JSS' },
      student: {
        enrollmentId: E(1),
        surname: 'Bello1',
        otherNames: 'Aisha Oluwaseun',
        admissionNumber: 'ASA/2024/001',
      },
      subjects: [
        {
          subjectId: S(1),
          name: 'English Language',
          test1: 18,
          test2: 17,
          exam: 50,
          total: 85,
          grade: 'A',
          remark: 'Excellent',
          classAverage: 80,
        },
        {
          subjectId: S(2),
          name: 'Mathematics',
          test1: 'ABS',
          test2: 15,
          exam: 45,
          total: 60,
          grade: 'B',
          remark: 'Very Good',
          classAverage: 60,
        },
      ],
      summary: {
        subjectsOffered: 2,
        subjectsComplete: 2,
        totalObtained: 145,
        totalPossible: 200,
        average: 72.5,
        position: 1,
        outOf: 3,
        complete: true,
      },
      gradeKey: DEFAULT_GRADE_BANDS,
      comments: { classTeacher: 'Neat work.', principal: null },
      show: { position: true, classAverage: true, grade: true, principalComment: false },
      generatedAt: '2026-12-10T09:00:00.000Z',
      publication: null,
    });
  });

  it('gives the tied student the same position', () => {
    expect(build(SETTING_DEFAULTS, 2).summary.position).toBe(1);
  });

  it('shows an incomplete student with position null and "—" totals', () => {
    const card = build(SETTING_DEFAULTS, 3);
    expect(card.summary).toMatchObject({
      position: null,
      complete: false,
      subjectsComplete: 1,
      average: 50,
    });
    expect(card.subjects[0]).toMatchObject({ exam: null, total: null, grade: null });
  });

  it('hides what the settings switch off, and shows the principal comment when on', () => {
    const card = build({
      ...SETTING_DEFAULTS,
      'reportCard.showPosition': false,
      'reportCard.showClassAverage': false,
      'reportCard.showGrade': false,
      'reportCard.showPrincipalComment': true,
    });
    expect(card.summary.position).toBeNull();
    expect(
      card.subjects.every((s) => s.grade === null && s.remark === null && s.classAverage === null),
    ).toBe(true);
    expect(card.comments.principal).toBe('Well done.');
    expect(card.show).toEqual({
      position: false,
      classAverage: false,
      grade: false,
      principalComment: true,
    });
  });

  it('contains no personal data beyond what the card prints', () => {
    expect(JSON.stringify(build())).not.toMatch(/student-1|parentPhone|dateOfBirth|homeAddress/);
  });
});
