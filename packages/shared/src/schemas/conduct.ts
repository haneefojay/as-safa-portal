import { z } from 'zod';
import { MAX_DAYS_OPENED, TRAIT_MAX, TRAIT_MIN } from '../conduct.js';
import { resultsLockReasonSchema, resultsTermSchema } from './results.js';

// ------------------------------------------- Affective domain and attendance (template, Dec 2026)

const traitSchema = z
  .number()
  .int('Whole numbers only.')
  .min(TRAIT_MIN, `From ${TRAIT_MIN} to ${TRAIT_MAX}.`)
  .max(TRAIT_MAX, `From ${TRAIT_MIN} to ${TRAIT_MAX}.`)
  .nullable();

const daysSchema = z
  .number()
  .int('Whole numbers only.')
  .min(0, 'Cannot be negative.')
  .max(MAX_DAYS_OPENED, `At most ${MAX_DAYS_OPENED}.`)
  .nullable();

/** The six traits, each 1–10 or null (not rated yet). */
export const affectiveValuesSchema = z.object({
  punctuality: traitSchema,
  neatness: traitSchema,
  honesty: traitSchema,
  cooperation: traitSchema,
  attentiveness: traitSchema,
  leadership: traitSchema,
});
export type AffectiveValues = z.infer<typeof affectiveValuesSchema>;

export const conductRowSchema = affectiveValuesSchema.extend({
  enrollmentId: z.uuid(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  daysPresent: daysSchema,
  /** Concurrency token (null = never saved). */
  conductAt: z.string().nullable(),
  /** Every trait and the days present are filled in. */
  complete: z.boolean(),
});
export type ConductRow = z.infer<typeof conductRowSchema>;

/** `GET /classes/:classId/terms/:termId/conduct`. */
export const classConductSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  term: resultsTermSchema,
  /** Set by an Admin on the term; days present cannot exceed it. Null until set. */
  daysOpened: z.number().int().nullable(),
  locked: z.boolean(),
  lockedReason: resultsLockReasonSchema.nullable(),
  /** The class teacher, while unlocked. */
  canEdit: z.boolean(),
  completion: z.object({ complete: z.number().int(), total: z.number().int() }),
  rows: z.array(conductRowSchema),
});
export type ClassConduct = z.infer<typeof classConductSchema>;

/** `PUT …/conduct`: `updatedAt` is the row's `conductAt` from the GET; a changed row → 409. */
export const saveConductRequestSchema = z.object({
  rows: z
    .array(
      affectiveValuesSchema.extend({
        enrollmentId: z.uuid(),
        daysPresent: daysSchema,
        updatedAt: z.string().nullable().optional(),
      }),
    )
    .min(1)
    .max(200)
    .refine(
      (rows) => new Set(rows.map((r) => r.enrollmentId)).size === rows.length,
      'Each student only once.',
    ),
});
export type SaveConductRequest = z.infer<typeof saveConductRequestSchema>;

export const saveConductResponseSchema = z.object({
  changed: z.number().int(),
  rows: z.array(conductRowSchema),
});
export type SaveConductResponse = z.infer<typeof saveConductResponseSchema>;

// ------------------------------------------------------------------------- Signatures

/** Whether a signature is on file (the image itself is served separately, never public). */
export const signatureStatusSchema = z.object({
  hasSignature: z.boolean(),
  updatedAt: z.string().nullable(),
});
export type SignatureStatus = z.infer<typeof signatureStatusSchema>;
