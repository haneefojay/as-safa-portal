import { z } from 'zod';
import { PROMOTION_OUTCOMES } from '../promotion.js';
import { classLevelSchema } from './academic.js';

// ------------------------------------------------------------------ BE-7.1 decisions

export const promotionOutcomeSchema = z.enum(PROMOTION_OUTCOMES);

/** `GET /sessions/:sessionId/promotion?classId=` */
export const promotionClassQuerySchema = z.object({ classId: z.uuid() });
export type PromotionClassQuery = z.infer<typeof promotionClassQuerySchema>;

/**
 * One decision. PROMOTED needs `nextClassId`; REPEATED defaults to the current class;
 * GRADUATED and WITHDRAWN have none.
 */
export const promotionDecisionInputSchema = z
  .object({
    enrollmentId: z.uuid(),
    outcome: promotionOutcomeSchema,
    nextClassId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
  })
  .superRefine((value, ctx) => {
    if (value.outcome === 'PROMOTED' && value.nextClassId === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['nextClassId'],
        message: 'Choose the class the student moves to.',
      });
    }
    if ((value.outcome === 'GRADUATED' || value.outcome === 'WITHDRAWN') && value.nextClassId) {
      ctx.addIssue({
        code: 'custom',
        path: ['nextClassId'],
        message: 'A graduated or withdrawn student has no next class.',
      });
    }
  });
export type PromotionDecisionInput = z.infer<typeof promotionDecisionInputSchema>;

/** `PUT /sessions/:sessionId/promotion`: bulk upsert, all or nothing. */
export const savePromotionDecisionsRequestSchema = z.object({
  decisions: z
    .array(promotionDecisionInputSchema)
    .min(1)
    .max(500)
    .refine(
      (rows) => new Set(rows.map((r) => r.enrollmentId)).size === rows.length,
      'Each student only once.',
    ),
});
export type SavePromotionDecisionsRequest = z.infer<typeof savePromotionDecisionsRequestSchema>;

export const savePromotionDecisionsResponseSchema = z.object({
  saved: z.number().int(),
  unchanged: z.number().int(),
});
export type SavePromotionDecisionsResponse = z.infer<typeof savePromotionDecisionsResponseSchema>;

/** `POST /sessions/:sessionId/promotion/mark-all`: the Admin then changes the exceptions. */
export const markAllPromotedRequestSchema = z.object({
  classId: z.uuid(),
  outcome: z.literal('PROMOTED'),
  nextClassId: z.uuid(),
});
export type MarkAllPromotedRequest = z.infer<typeof markAllPromotedRequestSchema>;

export const promotionDecisionSchema = z.object({
  outcome: promotionOutcomeSchema,
  nextClassId: z.uuid().nullable(),
  nextClassName: z.string().nullable(),
  decidedAt: z.string(),
  /** Set by the rollover; the decision can no longer change. */
  appliedAt: z.string().nullable(),
});
export type PromotionDecision = z.infer<typeof promotionDecisionSchema>;

export const promotionStudentSchema = z.object({
  enrollmentId: z.uuid(),
  studentId: z.uuid(),
  studentNumber: z.string(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  departmentId: z.uuid().nullable(),
  departmentName: z.string().nullable(),
  /** Third term average, for reference only: the platform applies no promotion rule. */
  thirdTermAverage: z.number().nullable(),
  suggestion: z.object({
    outcome: z.enum(['PROMOTED', 'GRADUATED']),
    nextClassId: z.uuid().nullable(),
    nextClassName: z.string().nullable(),
  }),
  decision: promotionDecisionSchema.nullable(),
});
export type PromotionStudent = z.infer<typeof promotionStudentSchema>;

/** Bounded by the size of one class, so not paginated. */
export const promotionClassSchema = z.object({
  sessionId: z.uuid(),
  sessionName: z.string(),
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  total: z.number().int(),
  decided: z.number().int(),
  applied: z.number().int(),
  students: z.array(promotionStudentSchema),
});
export type PromotionClass = z.infer<typeof promotionClassSchema>;

/** `GET /sessions/:sessionId/promotion/summary`: progress per class (FE-7.1 class list). */
export const promotionSummarySchema = z.object({
  sessionId: z.uuid(),
  sessionName: z.string(),
  classes: z.array(
    z.object({
      classId: z.uuid(),
      className: z.string(),
      classLevel: classLevelSchema,
      total: z.number().int(),
      decided: z.number().int(),
      applied: z.number().int(),
    }),
  ),
});
export type PromotionSummary = z.infer<typeof promotionSummarySchema>;

// ------------------------------------------------------------------ BE-7.2 rollover

export const rolloverPreviewQuerySchema = z.object({ toSessionId: z.uuid() });
export type RolloverPreviewQuery = z.infer<typeof rolloverPreviewQuerySchema>;

export const rolloverRequestSchema = z.object({ toSessionId: z.uuid() });
export type RolloverRequest = z.infer<typeof rolloverRequestSchema>;

const rolloverStudentSchema = z.object({
  enrollmentId: z.uuid(),
  studentId: z.uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  className: z.string(),
});
export type RolloverStudent = z.infer<typeof rolloverStudentSchema>;

export const rolloverConflictSchema = rolloverStudentSchema.extend({
  /** The class the student is already in for the target session. */
  existingClassName: z.string(),
  message: z.string(),
});
export type RolloverConflict = z.infer<typeof rolloverConflictSchema>;

export const rolloverPreviewSchema = z.object({
  fromSessionId: z.uuid(),
  fromSessionName: z.string(),
  toSessionId: z.uuid(),
  toSessionName: z.string(),
  /** Active students of the source session, and how many have a decision. */
  total: z.number().int(),
  decided: z.number().int(),
  /** Decisions a previous run already applied (skipped next time). */
  alreadyApplied: z.number().int(),
  /** Students the rollover would place, per next class (not yet applied). */
  nextClasses: z.array(
    z.object({
      classId: z.uuid(),
      className: z.string(),
      promoted: z.number().int(),
      repeated: z.number().int(),
      total: z.number().int(),
    }),
  ),
  graduated: z.number().int(),
  withdrawn: z.number().int(),
  /** Students moving into an SS class from a non-SS class: the Admin sets their department after. */
  needsDepartment: z.number().int(),
  /** Blocking: students without a decision. */
  missing: z.array(rolloverStudentSchema),
  /** Blocking: students already in the target session in another class. */
  conflicts: z.array(rolloverConflictSchema),
  canApply: z.boolean(),
});
export type RolloverPreview = z.infer<typeof rolloverPreviewSchema>;

export const rolloverResultSchema = z.object({
  fromSessionId: z.uuid(),
  toSessionId: z.uuid(),
  /** Decisions applied by this run. */
  applied: z.number().int(),
  enrollmentsCreated: z.number().int(),
  /** Already enrolled in the same class in the target session: kept, nothing created. */
  alreadyEnrolled: z.number().int(),
  graduated: z.number().int(),
  withdrawn: z.number().int(),
  needsDepartment: z.number().int(),
  /** Decisions an earlier run had applied. */
  skipped: z.number().int(),
});
export type RolloverResult = z.infer<typeof rolloverResultSchema>;
