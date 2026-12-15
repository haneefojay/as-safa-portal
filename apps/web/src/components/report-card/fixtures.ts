import {
  AFFECTIVE_TRAITS,
  DEFAULT_GRADE_BANDS,
  type PublicReportCard,
  publicReportCardSchema,
  type ReportCard,
} from '@asafa/shared';

const SUBJECTS = [
  'English Language',
  'Mathematics',
  'Basic Science',
  'Basic Technology',
  'Social Studies',
  'Civic Education',
  'Computer Studies',
  'Agricultural Science',
  'Home Economics',
  'Cultural and Creative Arts',
  'Physical and Health Education',
  'Business Studies',
  'History',
  'Islamic Religious Studies',
  'Yoruba',
  'French',
];

/** A 1×1 PNG: stands in for a signature image in tests. */
export const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABc3UBGAAAAABJRU5ErkJggg==';

/** Stands in for a student photo (ADR-0023) in tests; jsdom never decodes it. */
export const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/**
 * Aisha Bello, JSS2 A, First Term: complete, 3rd of 9, one ABS in Test 1 of English; present
 * 58 of 62 days; both signatures on file.
 */
export function aishaCard(overrides: Partial<ReportCard> = {}): ReportCard {
  return {
    schemaVersion: 2,
    status: 'DRAFT',
    school: {
      name: 'As-Safa Academy',
      tagline: 'Montessori. English and Arabic speaking.',
      motto: 'A Journey to Excellence',
      address: 'Agbara-Igbesa, Ogun State',
      phone: null,
      logoUrl: null,
    },
    term: {
      id: uuid(1),
      name: 'First Term',
      sessionName: '2026/2027',
      nextTermBegins: '2027-01-11',
    },
    class: { id: uuid(2), name: 'JSS2 A', level: 'JSS' },
    student: {
      enrollmentId: uuid(3),
      surname: 'Bello',
      otherNames: 'Aisha Zainab',
      admissionNumber: 'ASA/2026/001',
    },
    subjects: SUBJECTS.slice(0, 3).map((name, i) => ({
      subjectId: uuid(100 + i),
      name,
      test1: i === 0 ? 'ABS' : 15,
      test2: 14,
      exam: 45,
      total: i === 0 ? 59 : 74,
      grade: i === 0 ? 'D' : 'B',
      classAverage: 61.33,
      position: i === 0 ? 7 : 2,
    })),
    summary: {
      subjectsOffered: 3,
      subjectsComplete: 3,
      totalObtained: 207,
      totalPossible: 300,
      average: 69,
      position: 3,
      outOf: 9,
      complete: true,
    },
    gradeKey: DEFAULT_GRADE_BANDS.map((b) => ({ ...b })),
    affective: AFFECTIVE_TRAITS.map((t, i) => ({ key: t.key, label: t.label, value: 9 - (i % 3) })),
    attendance: { opened: 62, present: 58, absent: 4 },
    comments: {
      classTeacher: 'A hardworking student.',
      head: 'Keep it up, Aisha.',
    },
    signatures: {
      classTeacher: { name: 'Fatimah Adewale', image: TINY_PNG },
      head: { title: 'Head Teacher', image: TINY_PNG },
    },
    photo: null,
    show: { position: true, classAverage: true, grade: true },
    generatedAt: '2026-12-04T10:00:00.000Z',
    publication: null,
    ...overrides,
  };
}

export function manySubjectsCard(): ReportCard {
  const base = aishaCard();
  return {
    ...base,
    subjects: SUBJECTS.map((name, i) => ({ ...base.subjects[1]!, subjectId: uuid(200 + i), name })),
    summary: { ...base.summary, subjectsOffered: 16, subjectsComplete: 16 },
  };
}

/** Aisha's card as the parent page gets it (FE-6.1): no ids, no Admission Number. */
export function aishaPublicCard(): PublicReportCard {
  return publicReportCardSchema.parse({
    ...aishaCard({ status: 'PUBLISHED' }),
    publishedAt: '2026-12-12T10:00:00.000Z',
  });
}
