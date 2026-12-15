import {
  AFFECTIVE_TRAITS,
  type ComponentScore,
  computeTotal,
  DEFAULT_GRADE_BANDS,
  gradeFor,
  MAX_TOTAL,
  type ReportCard,
} from '@asafa/shared';
import { sampleSignatureDataUri } from './sample-signatures';

/** Fictional students for the PDF spike and renderer tests. Not real data. */
const SUBJECTS: [string, ComponentScore, ComponentScore, ComponentScore][] = [
  ['English Language', 16, 17, 48],
  ['Mathematics', 18, 19, 55],
  ['Basic Science', 14, 15, 41],
  ['Basic Technology', 12, 13, 38],
  ['Social Studies', 17, 16, 50],
  ['Civic Education', 15, 'ABS', 44],
  ['Islamic Religious Studies', 13, 14, 39],
  ['Yoruba', 11, 12, 30],
  ['Computer Studies', 19, 18, 57],
  ['Agricultural Science', 16, 15, 46],
  ['Cultural and Creative Arts', 14, 16, 43],
  ['Physical and Health Education', 18, 17, 51],
];

const EXTRA_SUBJECTS = [
  'French',
  'Arabic',
  'Home Economics',
  'Business Studies',
  'Security Education',
  'Music',
  'Literature in English',
  'Hausa',
  'Igbo',
  'Fine Art',
  'Technical Drawing',
  'Physics',
];

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A subject list of any length: the 12 above, then extra ones with made-up scores. */
export function fixtureSubjects(count: number): ReportCard['subjects'] {
  return Array.from({ length: count }, (_, i) => {
    const [name, test1, test2, exam] = SUBJECTS[i] ?? [
      EXTRA_SUBJECTS[i - SUBJECTS.length] ?? `Subject ${i + 1}`,
      10 + (i % 9),
      11 + (i % 8),
      30 + ((i * 7) % 29),
    ];
    const total = computeTotal({ test1, test2, exam });
    const band = gradeFor(total, DEFAULT_GRADE_BANDS);
    return {
      subjectId: uuid(100 + i),
      name,
      test1,
      test2,
      exam,
      total,
      grade: band?.grade ?? null,
      classAverage: 52.4 + (i % 5),
      position: 1 + ((i * 5) % 17),
    };
  });
}

export function buildReportCardFixture(
  overrides: { subjects?: ReportCard['subjects'] } & Partial<Omit<ReportCard, 'subjects'>> = {},
): ReportCard {
  const subjects = overrides.subjects ?? fixtureSubjects(12);
  const totals = subjects.map((s) => s.total ?? 0);
  const totalObtained = totals.reduce((sum, t) => sum + t, 0);
  const base: ReportCard = {
    schemaVersion: 2,
    status: 'PUBLISHED',
    school: {
      name: 'As-Safa Academy',
      tagline: 'Montessori. English and Arabic speaking.',
      motto: 'A Journey to Excellence',
      address: 'Agbara-Igbesa, Ogun State', // TODO(content): full postal address
      phone: '0803 123 4567',
      logoUrl: null,
    },
    term: {
      id: uuid(1),
      name: 'First Term',
      sessionName: '2026/2027',
      nextTermBegins: '2027-01-05',
    },
    class: { id: uuid(2), name: 'JSS2 A', level: 'JSS' },
    student: {
      enrollmentId: uuid(3),
      surname: 'Bello',
      otherNames: 'Aisha Oluwaseun',
      admissionNumber: 'ASA/2023/0142',
    },
    subjects,
    summary: {
      subjectsOffered: subjects.length,
      subjectsComplete: subjects.length,
      totalObtained,
      totalPossible: subjects.length * MAX_TOTAL,
      average: subjects.length ? Math.round((totalObtained / subjects.length) * 100) / 100 : null,
      position: 4,
      outOf: 31,
      complete: true,
    },
    gradeKey: DEFAULT_GRADE_BANDS.map((b) => ({ ...b })),
    affective: AFFECTIVE_TRAITS.map(({ key, label }, i) => ({
      key,
      label,
      value: [9, 8, 10, 8, 7, 6][i] ?? 8,
    })),
    attendance: { opened: 62, present: 58, absent: 4 },
    comments: {
      classTeacher:
        'Aisha is attentive and works well with others. She should keep practising her Yoruba reading at home, and her Mathematics this term was excellent.',
      head: 'A good result. Keep it up.',
    },
    signatures: {
      classTeacher: { name: 'Fatimah Adewale', image: sampleSignatureDataUri(0) },
      head: { title: 'Head Teacher', image: sampleSignatureDataUri(1) },
    },
    photo: null,
    show: { position: true, classAverage: true, grade: true },
    generatedAt: '2026-12-11T09:00:00.000Z',
    publication: { version: 1, publishedAt: '2026-12-11T09:00:00.000Z' },
  };
  return { ...base, ...overrides, subjects };
}

export const reportCardFixture: ReportCard = buildReportCardFixture();
