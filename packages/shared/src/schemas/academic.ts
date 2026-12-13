import { z } from 'zod';
import { CLASS_LEVELS, isValidSessionName } from '../academic.js';
import { MAX_DAYS_OPENED } from '../conduct.js';
import { isIsoDate } from '../dates.js';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';

/** `YYYY-MM-DD`. */
export const isoDateSchema = z.string().trim().refine(isIsoDate, 'Use a valid date (YYYY-MM-DD).');

/** `?active=true|false` in query strings. */
export const booleanQuerySchema = z.enum(['true', 'false']).transform((value) => value === 'true');

const nameSchema = z.string().trim().min(1, 'Required.').max(60, 'Use at most 60 characters.');

// ------------------------------------------------------------------ BE-2.1 sessions and terms

export const sessionNameSchema = z
  .string()
  .trim()
  .refine(isValidSessionName, 'Use the form 2026/2027 (two consecutive years).');

export const sessionStatusSchema = z.enum(['UPCOMING', 'CURRENT', 'CLOSED']);

export const createSessionRequestSchema = z
  .object({ name: sessionNameSchema, startDate: isoDateSchema, endDate: isoDateSchema })
  .refine((value) => value.startDate < value.endDate, {
    message: 'The session must start before it ends.',
    path: ['endDate'],
  });
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const updateSessionRequestSchema = z
  .object({ name: sessionNameSchema, startDate: isoDateSchema, endDate: isoDateSchema })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateSessionRequest = z.infer<typeof updateSessionRequestSchema>;

export const updateTermRequestSchema = z
  .object({
    startDate: isoDateSchema.nullable(),
    endDate: isoDateSchema.nullable(),
    nextTermBegins: isoDateSchema.nullable(),
    /** "Times school opened" on the report card (attendance). */
    daysOpened: z
      .number()
      .int('Whole numbers only.')
      .min(1, 'At least 1 day.')
      .max(MAX_DAYS_OPENED, `At most ${MAX_DAYS_OPENED} days.`)
      .nullable(),
  })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateTermRequest = z.infer<typeof updateTermRequestSchema>;

export const termSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  number: z.number().int(),
  name: z.string(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  nextTermBegins: z.string().nullable(),
  daysOpened: z.number().int().nullable(),
  isActive: z.boolean(),
});
export type Term = z.infer<typeof termSchema>;

export const sessionSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  status: sessionStatusSchema,
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const academicSessionSchema = sessionSummarySchema.extend({ terms: z.array(termSchema) });
export type AcademicSession = z.infer<typeof academicSessionSchema>;

export const sessionListQuerySchema = paginationQuerySchema;
export type SessionListQuery = z.infer<typeof sessionListQuerySchema>;
export const sessionListSchema = paginatedSchema(academicSessionSchema);

/** `GET /academic-context`: used by every screen. Both null until a term is activated. */
export const academicContextSchema = z.object({
  activeSession: sessionSummarySchema.nullable(),
  activeTerm: termSchema.nullable(),
});
export type AcademicContext = z.infer<typeof academicContextSchema>;

// ---------------------------------------------------------- BE-2.2 classes, departments, subjects

export const classLevelSchema = z.enum(CLASS_LEVELS);

export const schoolClassSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  level: classLevelSchema,
  sortOrder: z.number().int(),
  isActive: z.boolean(),
});
export type SchoolClass = z.infer<typeof schoolClassSchema>;

const sortOrderSchema = z.number().int().min(0).max(10_000);

export const createClassRequestSchema = z.object({
  name: nameSchema,
  level: classLevelSchema,
  sortOrder: sortOrderSchema,
});
export type CreateClassRequest = z.infer<typeof createClassRequestSchema>;

export const updateClassRequestSchema = z
  .object({
    name: nameSchema,
    level: classLevelSchema,
    sortOrder: sortOrderSchema,
    isActive: z.boolean(),
  })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateClassRequest = z.infer<typeof updateClassRequestSchema>;

export const classListQuerySchema = paginationQuerySchema.extend({
  active: booleanQuerySchema.optional(),
  level: classLevelSchema.optional(),
});
export type ClassListQuery = z.infer<typeof classListQuerySchema>;
export const classListSchema = paginatedSchema(schoolClassSchema);

export const departmentSchema = z.object({ id: z.uuid(), name: z.string() });
export type Department = z.infer<typeof departmentSchema>;
export const departmentRequestSchema = z.object({ name: nameSchema });
export type DepartmentRequest = z.infer<typeof departmentRequestSchema>;
export const departmentListQuerySchema = paginationQuerySchema;
export type DepartmentListQuery = z.infer<typeof departmentListQuerySchema>;
export const departmentListSchema = paginatedSchema(departmentSchema);

export const subjectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  isActive: z.boolean(),
});
export type Subject = z.infer<typeof subjectSchema>;

const subjectCodeSchema = z
  .string()
  .trim()
  .max(10, 'Use at most 10 characters.')
  .regex(/^[A-Za-z0-9]*$/, 'Use letters and digits only.')
  .transform((value) => (value === '' ? null : value.toUpperCase()));

export const createSubjectRequestSchema = z.object({
  name: nameSchema,
  code: subjectCodeSchema.nullish().transform((value) => value ?? null),
});
export type CreateSubjectRequest = z.infer<typeof createSubjectRequestSchema>;

export const updateSubjectRequestSchema = z
  .object({ name: nameSchema, code: subjectCodeSchema.nullable(), isActive: z.boolean() })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateSubjectRequest = z.infer<typeof updateSubjectRequestSchema>;

export const subjectListQuerySchema = paginationQuerySchema.extend({
  active: booleanQuerySchema.optional(),
});
export type SubjectListQuery = z.infer<typeof subjectListQuerySchema>;
export const subjectListSchema = paginatedSchema(subjectSchema);

/** `?sessionId=` on class sub-resources; defaults to the current session. */
export const sessionScopeQuerySchema = z.object({ sessionId: z.uuid().optional() });
export type SessionScopeQuery = z.infer<typeof sessionScopeQuerySchema>;

export const classSubjectSchema = z.object({
  subjectId: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  /** The choose-one group the subject belongs to (SS only). */
  groupId: z.uuid().nullable(),
});
export type ClassSubject = z.infer<typeof classSubjectSchema>;

export const classSubjectListSchema = z.object({
  classId: z.uuid(),
  sessionId: z.uuid(),
  subjects: z.array(classSubjectSchema),
});
export type ClassSubjectList = z.infer<typeof classSubjectListSchema>;

/** `force`: also remove a subject that already has results (BE-4: results soft-deleted). */
export const forceSchema = z.boolean().default(false);

export const replaceClassSubjectsRequestSchema = z.object({
  sessionId: z.uuid(),
  subjects: z
    .array(z.object({ subjectId: z.uuid(), sortOrder: sortOrderSchema }))
    .max(40)
    .refine(
      (items) => new Set(items.map((item) => item.subjectId)).size === items.length,
      'Each subject only once.',
    ),
  force: forceSchema,
});
export type ReplaceClassSubjectsRequest = z.infer<typeof replaceClassSubjectsRequestSchema>;

export const copyClassSubjectsRequestSchema = z
  .object({ fromSessionId: z.uuid(), toSessionId: z.uuid() })
  .refine((value) => value.fromSessionId !== value.toSessionId, {
    message: 'Choose two different sessions.',
    path: ['toSessionId'],
  });
export type CopyClassSubjectsRequest = z.infer<typeof copyClassSubjectsRequestSchema>;

export const subjectGroupSchema = z.object({
  id: z.uuid(),
  classId: z.uuid(),
  sessionId: z.uuid(),
  name: z.string(),
  subjects: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type SubjectGroup = z.infer<typeof subjectGroupSchema>;

export const subjectGroupListSchema = z.object({ items: z.array(subjectGroupSchema) });

const groupSubjectIdsSchema = z
  .array(z.uuid())
  .min(2, 'A group needs at least two subjects.')
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, 'Each subject only once.');

export const createSubjectGroupRequestSchema = z.object({
  sessionId: z.uuid(),
  name: nameSchema,
  subjectIds: groupSubjectIdsSchema,
});
export type CreateSubjectGroupRequest = z.infer<typeof createSubjectGroupRequestSchema>;

export const updateSubjectGroupRequestSchema = z
  .object({ name: nameSchema, subjectIds: groupSubjectIdsSchema })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateSubjectGroupRequest = z.infer<typeof updateSubjectGroupRequestSchema>;
