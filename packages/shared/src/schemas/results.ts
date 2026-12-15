import { z } from 'zod';
import { classLevelSchema } from './academic.js';
import { gradeBandSchema } from './settings.js';
import { publicationSmsSchema } from './sms.js';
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

/** Longest class teacher or head teacher comment (ADR-0010). */
export const COMMENT_MAX_LENGTH = 500;

/** Trimmed, at most 500 characters; empty means "no comment" and is stored as null. */
export const commentTextSchema = z
  .string()
  .trim()
  .max(COMMENT_MAX_LENGTH, `At most ${COMMENT_MAX_LENGTH} characters.`)
  .nullable();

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
  /** Admins (the head teacher's remark), while not published. */
  canEditPrincipal: z.boolean(),
  /** `reportCard.headTitle`, e.g. "Head Teacher" (Q9). */
  headTitle: z.string(),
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
  /** Students with every trait and the days present filled in. */
  conduct: progressSchema,
  /** Class-level items that stop publishing (see `publishBlockerSchema`). */
  blockers: z.number().int(),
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

/**
 * Class-level items that stop publishing even with "publish anyway": the report card cannot be
 * signed or show attendance without them (the school's template, 13 Dec 2026).
 */
export const publishBlockerCodeSchema = z.enum([
  'DAYS_OPENED_MISSING',
  'NO_CLASS_TEACHER',
  'CLASS_TEACHER_SIGNATURE_MISSING',
  'HEAD_SIGNATURE_MISSING',
  'DAYS_PRESENT_EXCEED_OPENED',
]);
export type PublishBlockerCode = z.infer<typeof publishBlockerCodeSchema>;

export const publishBlockerSchema = z.object({
  code: publishBlockerCodeSchema,
  message: z.string(),
});
export type PublishBlocker = z.infer<typeof publishBlockerSchema>;

export const classReviewSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  term: resultsTermSchema,
  status: classResultsStatusSchema,
  readyToPublish: z.boolean(),
  scores: progressSchema,
  comments: progressSchema,
  conduct: progressSchema,
  blockers: z.array(publishBlockerSchema),
  /** `reportCard.showPhoto`: the cards show photos, so students without one are listed. */
  photosShown: z.boolean(),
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
      studentId: z.uuid(),
      /** A photo is on file (ADR-0023). Never blocks publishing. */
      hasPhoto: z.boolean(),
      complete: z.boolean(),
      missingSubjects: z.array(z.string()),
      missingComment: z.boolean(),
      /** A trait or the days present not filled in. */
      missingConduct: z.boolean(),
      average: z.number().nullable(),
      position: z.number().int().nullable(),
    }),
  ),
});
export type ClassReview = z.infer<typeof classReviewSchema>;

export const reportCardParamsSchema = z.object({ enrollmentId: z.uuid(), termId: z.uuid() });
export const termParamsSchema = z.object({ termId: z.uuid() });

// ------------------------------------------------------------ BE-4.5 publish and unpublish

export const MAX_EDIT_WINDOW_DAYS = 7;

const reasonSchema = (min: number) =>
  z.string().trim().min(min, `At least ${min} characters.`).max(500, 'At most 500 characters.');

const actorSchema = z.object({ name: z.string() }).nullable();

export const publicationSchema = z.object({
  /** The publication row; null before the first publish. The SMS log's `sourceId` for results texts (FE-6.2). */
  id: z.uuid().nullable(),
  classId: z.uuid(),
  className: z.string(),
  term: resultsTermSchema,
  /** No publication yet reads as UNPUBLISHED with version 0. */
  status: z.enum(['PUBLISHED', 'UNPUBLISHED']),
  version: z.number().int(),
  publishedAt: z.iso.datetime().nullable(),
  publishedBy: actorSchema,
  unpublishedAt: z.iso.datetime().nullable(),
  unpublishedBy: actorSchema,
  unpublishReason: z.string().nullable(),
  forced: z.boolean(),
  forceReason: z.string().nullable(),
  /** Report cards stored for the current version. */
  snapshots: z.number().int(),
  editableUntil: z.iso.datetime().nullable(),
  /** Parent texts of the current version (BE-6.3); null before the first publish. */
  sms: publicationSmsSchema.nullable(),
});
export type Publication = z.infer<typeof publicationSchema>;

export const publishRequestSchema = z
  .object({
    /** Publish even with missing scores or comments (needs a reason). */
    force: z.boolean().default(false),
    forceReason: reasonSchema(10).optional(),
    /** Text parents (BE-6). False is allowed, e.g. republishing after a typo fix. */
    notifyParents: z.boolean(),
  })
  .refine((body) => !body.force || body.forceReason !== undefined, {
    path: ['forceReason'],
    message: 'Say why you are publishing with missing items.',
  });
export type PublishRequest = z.infer<typeof publishRequestSchema>;

export const unpublishRequestSchema = z.object({ reason: reasonSchema(10) });
export type UnpublishRequest = z.infer<typeof unpublishRequestSchema>;

export const editWindowRequestSchema = z.object({
  /** When the window closes: in the future, at most 7 days ahead. */
  until: z.iso.datetime({ offset: true }),
});
export type EditWindowRequest = z.infer<typeof editWindowRequestSchema>;

export const publishReadyRequestSchema = z.object({ notifyParents: z.boolean() });
export type PublishReadyRequest = z.infer<typeof publishReadyRequestSchema>;

export const publishReadyResponseSchema = z.object({
  /** One item per class that was ready when the request started. */
  items: z.array(
    z.object({
      classId: z.uuid(),
      className: z.string(),
      outcome: z.enum(['PUBLISHED', 'FAILED']),
      version: z.number().int().nullable(),
      /** Error code and message when FAILED (e.g. a save made the class incomplete). */
      error: z.object({ code: z.string(), message: z.string() }).nullable(),
    }),
  ),
});
export type PublishReadyResponse = z.infer<typeof publishReadyResponseSchema>;
