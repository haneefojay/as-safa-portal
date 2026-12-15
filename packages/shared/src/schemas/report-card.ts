import { z } from 'zod';
import { classLevelSchema } from './academic.js';

// ------------------------------------------------- BE-4.4 report card view model (ADR-0010)
// v2 (Dec 2026) follows the school's template: subject positions instead of remarks, the
// affective domain, attendance, the head teacher's remark and both signatures.

/** A number, `ABS` or not entered (null). */
export const componentScoreSchema = z.union([z.number().int(), z.literal('ABS'), z.null()]);

export const reportCardSubjectSchema = z.object({
  subjectId: z.uuid(),
  name: z.string(),
  test1: componentScoreSchema,
  test2: componentScoreSchema,
  exam: componentScoreSchema,
  /** Null until the subject is complete (prints as "—"). */
  total: z.number().int().nullable(),
  /** Null when incomplete or when grades are hidden by the setting. */
  grade: z.string().nullable(),
  /** Class average for the subject; null when hidden by the setting or nobody is complete. */
  classAverage: z.number().nullable(),
  /**
   * Position in the subject among students who offer it and are complete in it (competition
   * ranking). Null when incomplete or when positions are hidden by the setting.
   */
  position: z.number().int().nullable(),
});
export type ReportCardSubject = z.infer<typeof reportCardSubjectSchema>;

/** A signature image as a `data:image/png;base64,…` URI (frozen into published snapshots). */
export const signatureImageSchema = z.string().startsWith('data:image/png;base64,');

export const reportCardSignaturesSchema = z.object({
  /** The class's class teacher; image null until they add a signature. Null if none assigned. */
  classTeacher: z.object({ name: z.string(), image: signatureImageSchema.nullable() }).nullable(),
  /** The head of school; `title` from `reportCard.headTitle`. */
  head: z.object({ title: z.string(), image: signatureImageSchema.nullable() }),
});
export type ReportCardSignatures = z.infer<typeof reportCardSignaturesSchema>;

/**
 * The student's photo as a `data:image/jpeg;base64,…` URI (ADR-0023): a small 3:4 copy made
 * when the card is shown. Never frozen into a published snapshot, so removing the photo or
 * turning off `reportCard.showPhoto` takes it off every card at once.
 */
export const reportCardPhotoSchema = z.string().startsWith('data:image/jpeg;base64,');

export const reportCardAttendanceSchema = z.object({
  /** Days school opened this term (set by an Admin); null until set. */
  opened: z.number().int().nullable(),
  present: z.number().int().nullable(),
  /** `opened − present`; null when either is missing. */
  absent: z.number().int().nullable(),
});
export type ReportCardAttendance = z.infer<typeof reportCardAttendanceSchema>;

export const reportCardTraitSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** 1–10, or null when not rated. */
  value: z.number().int().nullable(),
});

/**
 * Everything a report card shows, already computed (ReportCardService.buildViewModel). The
 * portal, the PDF (BE-5) and the parent page (BE-6) all use it; published report cards are
 * stored as this payload (`ReportCardSnapshot`). Values hidden by a school setting are null.
 * No phone, address, date of birth or Student ID: only what the card prints.
 */
export const reportCardSchema = z.object({
  schemaVersion: z.literal(2),
  status: z.enum(['DRAFT', 'PUBLISHED']),
  school: z.object({
    name: z.string(),
    /** Optional line under the name, e.g. "Montessori. English and Arabic speaking." */
    tagline: z.string().nullable(),
    motto: z.string().nullable(),
    address: z.string(),
    phone: z.string().nullable(),
    logoUrl: z.string().nullable(),
  }),
  term: z.object({
    id: z.uuid(),
    name: z.string(),
    sessionName: z.string(),
    /** `YYYY-MM-DD` or null. */
    nextTermBegins: z.string().nullable(),
  }),
  class: z.object({ id: z.uuid(), name: z.string(), level: classLevelSchema }),
  student: z.object({
    enrollmentId: z.uuid(),
    surname: z.string(),
    otherNames: z.string(),
    admissionNumber: z.string(),
  }),
  subjects: z.array(reportCardSubjectSchema),
  summary: z.object({
    subjectsOffered: z.number().int(),
    subjectsComplete: z.number().int(),
    /** Sum of complete subject totals. */
    totalObtained: z.number().int(),
    totalPossible: z.number().int(),
    /** Mean of complete subject totals (2 dp). */
    average: z.number().nullable(),
    /** Null when hidden by the setting or the student has an incomplete subject. */
    position: z.number().int().nullable(),
    /** Number of students in the class. */
    outOf: z.number().int(),
    complete: z.boolean(),
  }),
  gradeKey: z.array(
    z.object({
      grade: z.string(),
      minScore: z.number().int(),
      maxScore: z.number().int(),
      remark: z.string(),
    }),
  ),
  /** The six traits in template order. */
  affective: z.array(reportCardTraitSchema),
  attendance: reportCardAttendanceSchema,
  comments: z.object({
    classTeacher: z.string().nullable(),
    /** The head teacher's remark (written by an Admin). */
    head: z.string().nullable(),
  }),
  signatures: reportCardSignaturesSchema,
  /** Null when the school hides photos, the student has none, or it is a stored snapshot. */
  photo: reportCardPhotoSchema.nullable(),
  show: z.object({
    position: z.boolean(),
    classAverage: z.boolean(),
    grade: z.boolean(),
  }),
  /** ISO time the card was computed (for a published card: when it was published). */
  generatedAt: z.string(),
  publication: z.object({ version: z.number().int(), publishedAt: z.string() }).nullable(),
});
export type ReportCard = z.infer<typeof reportCardSchema>;

/**
 * Snapshots are stored JSON. Version 1 (before the school's template) lacks the v2 fields:
 * fill them as empty so cards published before the change still render. Pure.
 */
export function upgradeReportCard(payload: unknown): ReportCard {
  const card = payload as Record<string, unknown> & { schemaVersion?: number };
  // The photo is never stored (ADR-0023); the service adds it when the card is shown.
  if (card.schemaVersion === 2) return { ...(payload as ReportCard), photo: null };
  const v1 = payload as Omit<
    ReportCard,
    'schemaVersion' | 'subjects' | 'school' | 'comments' | 'show' | 'photo'
  > & {
    subjects: (Omit<ReportCardSubject, 'position'> & { remark?: string | null })[];
    school: Omit<ReportCard['school'], 'tagline'>;
    comments: { classTeacher: string | null; principal?: string | null };
    show: ReportCard['show'] & { principalComment?: boolean };
  };
  return {
    ...v1,
    schemaVersion: 2,
    school: { ...v1.school, tagline: null },
    subjects: v1.subjects.map(({ remark: _remark, ...s }) => ({ ...s, position: null })),
    affective: [],
    attendance: { opened: null, present: null, absent: null },
    comments: { classTeacher: v1.comments.classTeacher, head: v1.comments.principal ?? null },
    signatures: { classTeacher: null, head: { title: 'Head Teacher', image: null } },
    photo: null,
    show: {
      position: v1.show.position,
      classAverage: v1.show.classAverage,
      grade: v1.show.grade,
    },
  };
}

/** `GET /me/results` (BE-4.6): terms with published results, newest first. */
export const myResultsSchema = z.object({
  items: z.array(
    z.object({
      termId: z.uuid(),
      termName: z.string(),
      sessionName: z.string(),
      className: z.string(),
      publishedAt: z.iso.datetime(),
    }),
  ),
});
export type MyResults = z.infer<typeof myResultsSchema>;

// ------------------------------------------------- BE-5.3 broadsheet

/** `?detail=totals` (default) or `components` (Test 1, Test 2 and Exam as well as the total). */
export const broadsheetDetailSchema = z.enum(['totals', 'components']);
export type BroadsheetDetail = z.infer<typeof broadsheetDetailSchema>;

export const broadsheetQuerySchema = z.object({
  detail: broadsheetDetailSchema.default('totals'),
});

export const broadsheetCellSchema = z.object({
  /** Null until the subject is complete (shows "—"). */
  total: z.number().int().nullable(),
  /** Null until complete. Always present here: the show settings apply to report cards only. */
  grade: z.string().nullable(),
  /** Null when `detail` is `totals`. */
  components: z
    .object({
      test1: componentScoreSchema,
      test2: componentScoreSchema,
      exam: componentScoreSchema,
    })
    .nullable(),
});
export type BroadsheetCell = z.infer<typeof broadsheetCellSchema>;

/**
 * `GET /classes/:classId/terms/:termId/broadsheet` (BE-5.3). Computed live from the same class
 * computation as the report cards, so the numbers match them. Admins only (Q11).
 */
export const broadsheetSchema = z.object({
  school: z.object({ name: z.string() }),
  class: z.object({ id: z.uuid(), name: z.string(), level: classLevelSchema }),
  term: z.object({ id: z.uuid(), name: z.string(), sessionName: z.string() }),
  detail: broadsheetDetailSchema,
  /** The class's results for the term are published. */
  published: z.boolean(),
  /** Columns, in report card order. */
  subjects: z.array(
    z.object({
      subjectId: z.uuid(),
      name: z.string(),
      /** Mean of complete totals (2 dp); null if nobody is complete. */
      classAverage: z.number().nullable(),
      highest: z.number().int().nullable(),
      lowest: z.number().int().nullable(),
      /** Students offering the subject (fewer than the class in SS). */
      offeredBy: z.number().int(),
    }),
  ),
  /** Rows, surname order. */
  students: z.array(
    z.object({
      enrollmentId: z.uuid(),
      admissionNumber: z.string(),
      surname: z.string(),
      otherNames: z.string(),
      /** One per subject, same order as `subjects`; null = not offered (SS), an empty cell. */
      cells: z.array(broadsheetCellSchema.nullable()),
      subjectsOffered: z.number().int(),
      subjectsComplete: z.number().int(),
      /** Sum of complete subject totals. */
      totalObtained: z.number().int(),
      /** Mean of complete subject totals over subjects offered (2 dp). */
      average: z.number().nullable(),
      /** Null while any offered subject is incomplete. */
      position: z.number().int().nullable(),
      complete: z.boolean(),
    }),
  ),
  summary: z.object({
    students: z.number().int(),
    /** Students with a position (every subject complete). */
    ranked: z.number().int(),
    /** Mean of the students' averages (2 dp); null if nobody has one. */
    classAverage: z.number().nullable(),
  }),
});
export type Broadsheet = z.infer<typeof broadsheetSchema>;
