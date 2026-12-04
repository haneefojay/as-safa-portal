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
