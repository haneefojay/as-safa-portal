import { type ReportCard } from '@asafa/shared';
import { changedReportCards } from './report-card-diff';

const SUBJECT_A = '00000000-0000-4000-8000-00000000000a';
const SUBJECT_B = '00000000-0000-4000-8000-00000000000b';

function card(overrides: {
  enrollmentId?: string;
  exam?: number | 'ABS' | null;
  grade?: string | null;
  position?: number | null;
  average?: number | null;
  classAverage?: number | null;
  classTeacher?: string | null;
  head?: string | null;
  subjectPosition?: number | null;
  daysPresent?: number | null;
  punctuality?: number | null;
  signature?: string | null;
  subjects?: string[];
  outOf?: number;
  generatedAt?: string;
}): ReportCard {
  const subjectIds = overrides.subjects ?? [SUBJECT_A, SUBJECT_B];
  return {
    schemaVersion: 2,
    status: 'PUBLISHED',
    school: {
      name: 'As-Safa Academy',
      tagline: null,
      motto: null,
      address: 'Agbara',
      phone: null,
      logoUrl: null,
    },
    term: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'First Term',
      sessionName: '2026/2027',
      nextTermBegins: null,
    },
    class: { id: '00000000-0000-4000-8000-000000000002', name: 'JSS2 A', level: 'JSS' },
    student: {
      enrollmentId: overrides.enrollmentId ?? '00000000-0000-4000-8000-000000000003',
      surname: 'Bello',
      otherNames: 'Aisha',
      admissionNumber: 'ASA/1',
    },
    subjects: subjectIds.map((subjectId, i) => ({
      subjectId,
      name: `Subject ${i}`,
      test1: 15,
      test2: 15,
      exam: i === 0 && overrides.exam !== undefined ? overrides.exam : 40,
      total: 70,
      grade: i === 0 && overrides.grade !== undefined ? overrides.grade : 'A',
      classAverage: overrides.classAverage === undefined ? 65 : overrides.classAverage,
      position: i === 0 && overrides.subjectPosition !== undefined ? overrides.subjectPosition : 3,
    })),
    summary: {
      subjectsOffered: subjectIds.length,
      subjectsComplete: subjectIds.length,
      totalObtained: 140,
      totalPossible: 200,
      average: overrides.average === undefined ? 70 : overrides.average,
      position: overrides.position === undefined ? 2 : overrides.position,
      outOf: overrides.outOf ?? 30,
      complete: true,
    },
    gradeKey: [],
    affective: [
      {
        key: 'punctuality',
        label: 'Punctuality',
        value: overrides.punctuality === undefined ? 8 : overrides.punctuality,
      },
      { key: 'neatness', label: 'Neatness', value: 7 },
    ],
    attendance: {
      opened: 60,
      present: overrides.daysPresent === undefined ? 58 : overrides.daysPresent,
      absent: 2,
    },
    comments: {
      classTeacher: overrides.classTeacher === undefined ? 'Good work.' : overrides.classTeacher,
      head: overrides.head === undefined ? null : overrides.head,
    },
    signatures: {
      classTeacher: { name: 'Fatimah Adewale', image: overrides.signature ?? null },
      head: { title: 'Head Teacher', image: null },
    },
    photo: null,
    show: { position: true, classAverage: true, grade: true },
    generatedAt: overrides.generatedAt ?? '2026-12-01T10:00:00.000Z',
    publication: { version: 1, publishedAt: '2026-12-01T10:00:00.000Z' },
  };
}

const E1 = '00000000-0000-4000-8000-0000000000e1';
const diff = (before: ReportCard, after: ReportCard) =>
  changedReportCards(new Map([[E1, before]]), new Map([[E1, after]])).get(E1);

describe('changedReportCards (ADR-0020)', () => {
  it('ignores what moves for the whole class or comes from settings', () => {
    expect(
      diff(
        card({}),
        card({
          classAverage: 61.5,
          outOf: 31,
          generatedAt: '2026-12-09T00:00:00Z',
          signature: 'data:image/png;base64,AAAA',
        }),
      ),
    ).toBeUndefined();
  });

  it.each([
    ['a component score', { exam: 41 }],
    ['an absence', { exam: 'ABS' as const }],
    ['a grade (for example after the grade bands were edited)', { grade: 'B' }],
    ['the average', { average: 70.5 }],
    ["the class teacher's comment", { classTeacher: 'Excellent work.' }],
    ["the head teacher's remark", { head: 'Well done.' }],
    ['the days present', { daysPresent: 50 }],
    ['an affective trait', { punctuality: 9 }],
    ['the subjects offered', { subjects: [SUBJECT_A] }],
    [
      'a subject swapped for another',
      { subjects: [SUBJECT_A, '00000000-0000-4000-8000-00000000000c'] },
    ],
  ])('counts %s as RESULTS', (_label, overrides) => {
    expect(diff(card({}), card(overrides))).toBe('RESULTS');
  });

  it('counts a position move alone as POSITION', () => {
    expect(diff(card({ position: 2 }), card({ position: 3 }))).toBe('POSITION');
  });

  it('counts a subject position move alone as POSITION', () => {
    expect(diff(card({ subjectPosition: 3 }), card({ subjectPosition: 4 }))).toBe('POSITION');
  });

  it('reports RESULTS when the position moved as well', () => {
    expect(diff(card({ position: 2 }), card({ position: 1, exam: 50 }))).toBe('RESULTS');
  });

  it('never counts position while it is hidden (null on both versions)', () => {
    expect(diff(card({ position: null }), card({ position: null }))).toBeUndefined();
  });

  it('leaves out students who are new, or no longer in the class', () => {
    const E2 = '00000000-0000-4000-8000-0000000000e2';
    const result = changedReportCards(
      new Map([[E1, card({})]]),
      new Map([[E2, card({ enrollmentId: E2 })]]),
    );
    expect(result.size).toBe(0);
  });
});
