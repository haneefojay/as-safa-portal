import { z } from 'zod';
import { classLevelSchema } from './academic.js';
import { gradeBandSchema } from './settings.js';
import { SCORE_LIMITS, type ScoreComponent } from '../scoring.js';

// ---------------------------------------------------------------- BE-4.2 score sheets

/** A whole number from 0 to the component's limit, or null (Q18: whole numbers only). */
const component = (name: ScoreComponent) =>
  z
    .number()
    .int('Whole numbers only.')
    .min(0, 'Cannot be negative.')
    .max(SCORE_LIMITS[name], `Must be at most ${SCORE_LIMITS[name]}.`)
    .nullable();

/** Stored shape of the three components: a number, ABS (flag) or nothing (Q13). */
export const scoreComponentsSchema = z.object({
  test1: component('test1'),
  test2: component('test2'),
  exam: component('exam'),
  test1Absent: z.boolean(),
  test2Absent: z.boolean(),
  examAbsent: z.boolean(),
});
export type ScoreComponents = z.infer<typeof scoreComponentsSchema>;

export const scoreSheetQuerySchema = z.object({
  classId: z.uuid(),
  subjectId: z.uuid(),
  termId: z.uuid(),
});
export type ScoreSheetQuery = z.infer<typeof scoreSheetQuerySchema>;

/** Why a sheet cannot be edited. */
export const resultsLockReasonSchema = z.enum(['PUBLISHED', 'TERM_NOT_ACTIVE']);
export type ResultsLockReason = z.infer<typeof resultsLockReasonSchema>;

/** Teachers see names, Admission Numbers and scores only (ADR-0007). */
export const scoreSheetRowSchema = scoreComponentsSchema.extend({
  enrollmentId: z.uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  total: z.number().int(),
  grade: z.string().nullable(),
  remark: z.string().nullable(),
  complete: z.boolean(),
  /** Send back unchanged with the next save (optimistic concurrency); null = no result yet. */
  updatedAt: z.string().nullable(),
});
export type ScoreSheetRow = z.infer<typeof scoreSheetRowSchema>;

export const resultsTermSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  sessionName: z.string(),
  isActive: z.boolean(),
});
export type ResultsTerm = z.infer<typeof resultsTermSchema>;

export const scoreSheetSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  subjectId: z.uuid(),
  subjectName: z.string(),
  term: z.object({
    id: z.uuid(),
    name: z.string(),
    sessionName: z.string(),
    isActive: z.boolean(),
  }),
  locked: z.boolean(),
  lockedReason: resultsLockReasonSchema.nullable(),
  /** True only for the assigned teacher while unlocked. Admins read only (brief §4). */
  canEdit: z.boolean(),
  /** Grade bands for the class's level, to show the grade while typing. */
  bands: z.array(gradeBandSchema),
  completion: z.object({ complete: z.number().int(), total: z.number().int() }),
  rows: z.array(scoreSheetRowSchema),
});
export type ScoreSheet = z.infer<typeof scoreSheetSchema>;

const notBothScoredAndAbsent = (row: ScoreComponents, ctx: z.RefinementCtx) => {
  for (const name of ['test1', 'test2', 'exam'] as const) {
    if (row[name] !== null && row[`${name}Absent`]) {
      ctx.addIssue({
        code: 'custom',
        path: [`${name}Absent`],
        message: 'A score cannot also be marked ABS.',
      });
    }
  }
};

export const scoreSheetSaveRowSchema = scoreComponentsSchema
  .extend({
    enrollmentId: z.uuid(),
    /** `updatedAt` from the sheet (null for a student with no result yet). */
    updatedAt: z.string().nullable(),
  })
  .superRefine(notBothScoredAndAbsent);
export type ScoreSheetSaveRow = z.infer<typeof scoreSheetSaveRowSchema>;

/** `PUT /score-sheets`: changed rows only; partial rows allowed (save as you go). */
export const saveScoreSheetRequestSchema = z.object({
  classId: z.uuid(),
  subjectId: z.uuid(),
  termId: z.uuid(),
  rows: z
    .array(scoreSheetSaveRowSchema)
    .min(1)
    .max(200)
    .refine(
      (rows) => new Set(rows.map((r) => r.enrollmentId)).size === rows.length,
      'Each student only once.',
    ),
});
export type SaveScoreSheetRequest = z.infer<typeof saveScoreSheetRequestSchema>;

export const saveScoreSheetResponseSchema = z.object({
  /** Rows whose result changed (and got an audit entry). */
  changed: z.number().int(),
  /** Every submitted row, recomputed by the server. */
  rows: z.array(scoreSheetRowSchema),
});
export type SaveScoreSheetResponse = z.infer<typeof saveScoreSheetResponseSchema>;

// ---------------------------------------------------------------- BE-4.3 comments

/** Trimmed, at most 500 characters; empty means "no comment" and is stored as null. */
export const commentTextSchema = z.string().trim().max(500, 'At most 500 characters.').nullable();

export const classTermParamsSchema = z.object({ classId: z.uuid(), termId: z.uuid() });

export const commentRowSchema = z.object({
  enrollmentId: z.uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  classTeacherComment: z.string().nullable(),
  /** Concurrency token for the class teacher comment (null = never written). */
  classTeacherCommentAt: z.string().nullable(),
  principalComment: z.string().nullable(),
  principalCommentAt: z.string().nullable(),
  /** Average of complete subjects so far (helps the teacher write). */
  average: z.number().nullable(),
  subjects: z.object({ complete: z.number().int(), total: z.number().int() }),
});
export type CommentRow = z.infer<typeof commentRowSchema>;

export const classCommentsSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  term: resultsTermSchema,
  locked: z.boolean(),
  lockedReason: resultsLockReasonSchema.nullable(),
  /** Class teacher, while unlocked. */
  canEdit: z.boolean(),
  /** Admins, while not published. */
  canEditPrincipal: z.boolean(),
  /** `reportCard.showPrincipalComment` (Q9). */
  showPrincipalComment: z.boolean(),
  completion: z.object({ comments: z.number().int(), total: z.number().int() }),
  rows: z.array(commentRowSchema),
});
export type ClassComments = z.infer<typeof classCommentsSchema>;

const uniqueRows = <T extends { enrollmentId: string }>(rows: T[]) =>
  new Set(rows.map((r) => r.enrollmentId)).size === rows.length;

/** `updatedAt`: the comment's `...CommentAt` from the GET; when sent, a changed comment → 409. */
export const saveCommentsRequestSchema = z.object({
  rows: z
    .array(
      z.object({
        enrollmentId: z.uuid(),
        classTeacherComment: commentTextSchema,
        updatedAt: z.string().nullable().optional(),
      }),
    )
    .min(1)
    .max(200)
    .refine(uniqueRows, 'Each student only once.'),
});
export type SaveCommentsRequest = z.infer<typeof saveCommentsRequestSchema>;

export const savePrincipalCommentsRequestSchema = z.object({
  rows: z
    .array(
      z.object({
        enrollmentId: z.uuid(),
        principalComment: commentTextSchema,
        updatedAt: z.string().nullable().optional(),
      }),
    )
    .min(1)
    .max(200)
    .refine(uniqueRows, 'Each student only once.'),
});
export type SavePrincipalCommentsRequest = z.infer<typeof savePrincipalCommentsRequestSchema>;

export const saveCommentsResponseSchema = z.object({
  changed: z.number().int(),
  rows: z.array(commentRowSchema),
});
export type SaveCommentsResponse = z.infer<typeof saveCommentsResponseSchema>;

export const commentBankSchema = z.object({ items: z.array(z.string()) });
export type CommentBank = z.infer<typeof commentBankSchema>;

// ---------------------------------------------------------------- BE-4.4 Admin review

/** Overview status: nothing entered, some entered, ready to publish, published. */
export const classResultsStatusSchema = z.enum([
  'NOT_STARTED',
  'IN_PROGRESS',
  'READY',
  'PUBLISHED',
]);
export type ClassResultsStatus = z.infer<typeof classResultsStatusSchema>;

const progressSchema = z.object({
  complete: z.number().int(),
  total: z.number().int(),
  /** Rounded down, so 100 means everything is done. */
  percent: z.number().int(),
});

export const resultsOverviewItemSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  students: z.number().int(),
  subjects: z.number().int(),
  /** Student-subject results complete. */
  scores: progressSchema,
  /** Students with a class teacher comment. */
  comments: progressSchema,
  status: classResultsStatusSchema,
  readyToPublish: z.boolean(),
});
export type ResultsOverviewItem = z.infer<typeof resultsOverviewItemSchema>;

export const resultsOverviewSchema = z.object({
  term: resultsTermSchema,
  items: z.array(resultsOverviewItemSchema),
});
export type ResultsOverview = z.infer<typeof resultsOverviewSchema>;

const studentNameSchema = z.object({
  enrollmentId: z.uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
});

export const classReviewSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  term: resultsTermSchema,
  status: classResultsStatusSchema,
  readyToPublish: z.boolean(),
  scores: progressSchema,
  comments: progressSchema,
  subjects: z.array(
    z.object({
      subjectId: z.uuid(),
      name: z.string(),
      /** The active teacher (phone in E.164, for the Admin to call), or null if unassigned. */
      teacher: z.object({ name: z.string(), phone: z.string() }).nullable(),
      entered: z.number().int(),
      total: z.number().int(),
      missing: z.array(studentNameSchema),
    }),
  ),
  students: z.array(
    studentNameSchema.extend({
      complete: z.boolean(),
      missingSubjects: z.array(z.string()),
      missingComment: z.boolean(),
      average: z.number().nullable(),
      position: z.number().int().nullable(),
    }),
  ),
});
export type ClassReview = z.infer<typeof classReviewSchema>;

export const reportCardParamsSchema = z.object({ enrollmentId: z.uuid(), termId: z.uuid() });
export const termParamsSchema = z.object({ termId: z.uuid() });
