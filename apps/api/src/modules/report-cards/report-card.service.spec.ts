import { DEFAULT_GRADE_BANDS, SETTING_DEFAULTS } from '@asafa/shared';
import { sampleSignatureDataUri } from './render/sample-signatures';
import { computeClassResults, type ResultRecord } from '../results/class-results';
import { type ClassRoster } from '../results/results-scope';
import sharp from 'sharp';
import { type FileStorage } from '../../infra/file-storage/file-storage.service';
import { type PrismaService } from '../../infra/prisma/prisma.service';
import { snapshotOf } from '../results/publish.service';
import { type GradeBandsService } from '../settings/grade-bands.service';
import { type SettingsService } from '../settings/settings.service';
import { type SignaturesService } from '../signatures/signatures.service';
import {
  conductComplete,
  publishBlockers,
  ReportCardService,
  type StudentTermRecord,
  toReportCard,
} from './report-card.service';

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
    photoKey: n === 1 ? `private/photos/${n}.webp` : null,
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
  daysOpened: 62,
};

const school = {
  name: 'As-Safa Academy',
  tagline: null,
  motto: null,
  address: 'Agbara-Igbesa',
  phone: null,
  logoUrl: null,
};

const record = (overrides: Partial<StudentTermRecord> = {}): StudentTermRecord => ({
  enrollmentId: E(1),
  classTeacherComment: 'Neat work.',
  principalComment: 'Well done.',
  daysPresent: 58,
  punctuality: 9,
  neatness: 8,
  honesty: 10,
  cooperation: 8,
  attentiveness: 7,
  leadership: 6,
  ...overrides,
});

const signatures = {
  classTeacher: { name: 'Fatimah Adewale', image: sampleSignatureDataUri(0) },
  head: { title: 'Head Teacher', image: sampleSignatureDataUri(1) },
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
      comments: new Map([[E(1), record()]]),
      signatures,
      generatedAt: new Date('2026-12-10T09:00:00Z'),
    },
    roster.students[enrollment - 1]!,
  );
};

describe('toReportCard', () => {
  it('builds the full view model with ties, ABS and the class averages', () => {
    expect(build()).toEqual({
      schemaVersion: 2,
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
          classAverage: 80,
          position: 1,
        },
        {
          subjectId: S(2),
          name: 'Mathematics',
          test1: 'ABS',
          test2: 15,
          exam: 45,
          total: 60,
          grade: 'C',
          classAverage: 60,
          position: 2,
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
      affective: [
        { key: 'punctuality', label: 'Punctuality', value: 9 },
        { key: 'neatness', label: 'Neatness', value: 8 },
        { key: 'honesty', label: 'Honesty', value: 10 },
        { key: 'cooperation', label: 'Cooperation', value: 8 },
        { key: 'attentiveness', label: 'Attentiveness', value: 7 },
        { key: 'leadership', label: 'Leadership', value: 6 },
      ],
      attendance: { opened: 62, present: 58, absent: 4 },
      comments: { classTeacher: 'Neat work.', head: 'Well done.' },
      signatures,
      photo: null,
      show: { position: true, classAverage: true, grade: true },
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

  it('hides what the settings switch off, subject positions included', () => {
    const card = build({
      ...SETTING_DEFAULTS,
      'reportCard.showPosition': false,
      'reportCard.showClassAverage': false,
      'reportCard.showGrade': false,
    });
    expect(card.summary.position).toBeNull();
    expect(
      card.subjects.every(
        (s) => s.grade === null && s.position === null && s.classAverage === null,
      ),
    ).toBe(true);
    expect(card.comments.head).toBe('Well done.');
    expect(card.show).toEqual({ position: false, classAverage: false, grade: false });
  });

  it('leaves attendance and traits empty for a student with nothing entered', () => {
    const card = build(SETTING_DEFAULTS, 2);
    expect(card.attendance).toEqual({ opened: 62, present: null, absent: null });
    expect(card.affective.every((t) => t.value === null)).toBe(true);
    expect(card.comments).toEqual({ classTeacher: null, head: null });
  });

  it('contains no personal data beyond what the card prints', () => {
    expect(JSON.stringify(build())).not.toMatch(/student-1|parentPhone|dateOfBirth|homeAddress/);
  });

  it('never computes a photo, even with the setting on and a photo on file (ADR-0023)', () => {
    expect(build({ ...SETTING_DEFAULTS, 'reportCard.showPhoto': true }).photo).toBeNull();
  });
});

describe('snapshotOf', () => {
  it('never stores a photo in a published snapshot (ADR-0023)', () => {
    const card = { ...build(), photo: 'data:image/jpeg;base64,AAAA' };
    expect(snapshotOf(card, 1, new Date('2026-12-15T09:00:00Z')).photo).toBeNull();
  });
});

describe('ReportCardService.withPhoto', () => {
  let stored: Buffer;

  beforeAll(async () => {
    stored = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#8a6' } })
      .webp()
      .toBuffer();
  });

  /** Only what withPhoto touches: the setting, the student's photo key and file storage. */
  const service = (opts: { show: boolean; photoKey: string | null; file: Buffer | null }) => {
    const prisma = {
      enrollment: {
        findUnique: jest.fn().mockResolvedValue({ student: { photoKey: opts.photoKey } }),
      },
    };
    const settings = { get: jest.fn().mockResolvedValue(opts.show) };
    const storage = { get: jest.fn().mockResolvedValue(opts.file) };
    return new ReportCardService(
      prisma as unknown as PrismaService,
      {} as GradeBandsService,
      settings as unknown as SettingsService,
      {} as SignaturesService,
      storage as unknown as FileStorage,
    );
  };

  it('adds a small JPEG data URI when the school shows photos and one is on file', async () => {
    const card = await service({ show: true, photoKey: 'k', file: stored }).withPhoto(build());
    expect(card.photo).toMatch(/^data:image\/jpeg;base64,/);
    const jpeg = Buffer.from(card.photo!.split(',')[1]!, 'base64');
    expect((await sharp(jpeg).metadata()).format).toBe('jpeg');
  });

  it('leaves the photo off when the setting is off, even if one is on file', async () => {
    const withOne = { ...build(), photo: 'data:image/jpeg;base64,AAAA' };
    const card = await service({ show: false, photoKey: 'k', file: stored }).withPhoto(withOne);
    expect(card.photo).toBeNull();
  });

  it('prints without a photo when the student has none, the file is gone or unreadable', async () => {
    for (const opts of [
      { photoKey: null, file: stored },
      { photoKey: 'k', file: null },
      { photoKey: 'k', file: Buffer.from('not an image') },
    ]) {
      expect((await service({ show: true, ...opts }).withPhoto(build())).photo).toBeNull();
    }
  });
});

describe('conductComplete', () => {
  it('needs every trait and the days present', () => {
    expect(conductComplete(record())).toBe(true);
    expect(conductComplete(record({ leadership: null }))).toBe(false);
    expect(conductComplete(record({ daysPresent: null }))).toBe(false);
    expect(conductComplete(undefined)).toBe(false);
  });
});

describe('publishBlockers', () => {
  const codes = (overrides: Partial<Parameters<typeof publishBlockers>[0]> = {}) =>
    publishBlockers({
      term,
      className: 'JSS2 A',
      signatures,
      records: [record()],
      ...overrides,
    }).map((b) => b.code);

  it('has none when the days opened and both signatures are set', () => {
    expect(codes()).toEqual([]);
  });

  it('needs the days school opened', () => {
    expect(codes({ term: { ...term, daysOpened: null } })).toEqual(['DAYS_OPENED_MISSING']);
  });

  it('flags days present above the days opened', () => {
    expect(codes({ records: [record({ daysPresent: 63 })] })).toEqual([
      'DAYS_PRESENT_EXCEED_OPENED',
    ]);
  });

  it('needs a class teacher with a signature, and the head signature', () => {
    expect(codes({ signatures: { ...signatures, classTeacher: null } })).toEqual([
      'NO_CLASS_TEACHER',
    ]);
    expect(
      codes({
        signatures: {
          classTeacher: { name: 'Fatimah Adewale', image: null },
          head: { title: 'Head Teacher', image: null },
        },
      }),
    ).toEqual(['CLASS_TEACHER_SIGNATURE_MISSING', 'HEAD_SIGNATURE_MISSING']);
  });
});
