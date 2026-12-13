import { z } from 'zod';
import { CLASS_LEVELS } from '../academic.js';
import { validateBands } from '../grading.js';
import { MAX_TOTAL } from '../scoring.js';

// ------------------------------------------------------------------- BE-4.1 grade bands

export const gradeBandSchema = z.object({
  minScore: z.number().int().min(0).max(MAX_TOTAL),
  maxScore: z.number().int().min(0).max(MAX_TOTAL),
  grade: z.string().trim().min(1).max(3),
  remark: z.string().trim().min(1).max(40),
});
export type GradeBandInput = z.infer<typeof gradeBandSchema>;

export const gradeBandLevelSchema = z.enum(CLASS_LEVELS);

export const gradeBandSetSchema = z.object({
  level: gradeBandLevelSchema,
  /** Highest band first. */
  bands: z.array(gradeBandSchema),
});
export type GradeBandSet = z.infer<typeof gradeBandSetSchema>;

export const gradeBandListQuerySchema = z.object({ level: gradeBandLevelSchema.optional() });
export type GradeBandListQuery = z.infer<typeof gradeBandListQuerySchema>;

export const gradeBandListSchema = z.object({ items: z.array(gradeBandSetSchema) });
export type GradeBandList = z.infer<typeof gradeBandListSchema>;

/** Most bands one level can have. */
export const GRADE_BANDS_MAX = 12;

/** `PUT /grade-bands`: replaces one level's bands. They must cover 0–100 exactly once. */
export const replaceGradeBandsRequestSchema = z
  .object({
    level: gradeBandLevelSchema,
    bands: z.array(gradeBandSchema).min(1).max(GRADE_BANDS_MAX),
  })
  .superRefine((body, ctx) => {
    for (const problem of validateBands(body.bands)) {
      ctx.addIssue({
        code: 'custom',
        message: problem.message,
        path: problem.index === null ? ['bands'] : ['bands', problem.index],
      });
    }
  });
export type ReplaceGradeBandsRequest = z.infer<typeof replaceGradeBandsRequestSchema>;

// ------------------------------------------------------------------- BE-4.1 public school

/** `GET /public/school`: for the login page, parent page and website. */
export const publicSchoolSchema = z.object({
  name: z.string(),
  tagline: z.string().nullable(),
  motto: z.string().nullable(),
  address: z.string(),
  phone: z.string().nullable(),
  /** `/api/v1/public/files/...`, or null until the Admin uploads a logo. */
  logoUrl: z.string().nullable(),
});
export type PublicSchool = z.infer<typeof publicSchoolSchema>;
