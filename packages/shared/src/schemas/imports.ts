import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { createStudentRequestSchema } from './student.js';
import { createTeacherRequestSchema } from './teacher.js';

// ------------------------------------------------------------------- BE-3 bulk import

/** Limits from ADR-0012. */
export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 3000;
/** Rows committed per transaction (BE-3.3). */
export const IMPORT_COMMIT_CHUNK_SIZE = 200;
/** Staged batches (and their personal data) are kept this long (security doc: 24 hours). */
export const IMPORT_STAGING_HOURS = 24;
/** The one-time credential download stays available this long after commit (Q21). */
export const IMPORT_CREDENTIALS_TTL_SECONDS = 60 * 60;

export const importTypeSchema = z.enum(['STUDENTS', 'TEACHERS']);
export type ImportType = z.infer<typeof importTypeSchema>;

export const importStatusSchema = z.enum(['STAGED', 'COMMITTED', 'EXPIRED']);
export type ImportStatus = z.infer<typeof importStatusSchema>;

/**
 * - `valid`: a new record will be created.
 * - `update`: every identifier matches one existing record; updated in create-and-update mode.
 * - `duplicate`: repeats an identifier of an earlier row in the same file; never imported.
 * - `invalid`: has errors, including an identifier that belongs to a different record.
 */
export const importRowStatusSchema = z.enum(['valid', 'update', 'duplicate', 'invalid']);
export type ImportRowStatus = z.infer<typeof importRowStatusSchema>;

/** What commit did with a row. `unchanged`: an update row whose values were already current. */
export const importRowOutcomeSchema = z.enum(['created', 'updated', 'unchanged', 'skipped']);
export type ImportRowOutcome = z.infer<typeof importRowOutcomeSchema>;

export const importCommitModeSchema = z.enum(['create-only', 'create-and-update']);
export type ImportCommitMode = z.infer<typeof importCommitModeSchema>;

/** One problem in a row; `column` is the template's column name, e.g. "Parent phone". */
export const importRowErrorSchema = z.object({
  column: z.string().nullable(),
  message: z.string(),
});
export type ImportRowError = z.infer<typeof importRowErrorSchema>;

/**
 * `valid` = `creates` + `updates` (rows that can be committed);
 * `total` = `valid` + `invalid` + `duplicates`.
 */
export const importSummarySchema = z.object({
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
  duplicates: z.number().int(),
  updates: z.number().int(),
  creates: z.number().int(),
});
export type ImportSummary = z.infer<typeof importSummarySchema>;

export const importCommitRequestSchema = z.object({ mode: importCommitModeSchema });
export type ImportCommitRequest = z.infer<typeof importCommitRequestSchema>;

export const importCommitResultSchema = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  /** Rows not written: invalid, duplicate, unchanged, update rows in create-only mode, or taken since staging. */
  skipped: z.number().int(),
  /** Until when the one-time credential zip can be downloaded; `null` if no account was created. */
  credentialsAvailableUntil: z.string().nullable(),
});
export type ImportCommitResult = z.infer<typeof importCommitResultSchema>;

const userRefSchema = z.object({ id: z.uuid(), displayName: z.string() });

export const importBatchSchema = z.object({
  id: z.uuid(),
  type: importTypeSchema,
  status: importStatusSchema,
  fileName: z.string(),
  sheetName: z.string(),
  summary: importSummarySchema,
  createdAt: z.string(),
  createdBy: userRefSchema,
  /** Staged rows are deleted after this time; an expired batch cannot be committed. */
  expiresAt: z.string(),
  committedAt: z.string().nullable(),
  committedBy: userRefSchema.nullable(),
  commitMode: importCommitModeSchema.nullable(),
  commitResult: importCommitResultSchema.nullable(),
  credentialsAvailableUntil: z.string().nullable(),
  credentialsDownloadedAt: z.string().nullable(),
  credentialsDownloadedBy: userRefSchema.nullable(),
});
export type ImportBatch = z.infer<typeof importBatchSchema>;

/**
 * A row in the preview. `cells` holds the row's values under the template's column names.
 * A valid phone number is masked (no full phone numbers in list responses); an invalid one is
 * shown as typed so the Admin can see what to fix.
 */
export const importRowSchema = z.object({
  rowNumber: z.number().int(),
  status: importRowStatusSchema,
  errors: z.array(importRowErrorSchema),
  warnings: z.array(z.string()),
  cells: z.record(z.string(), z.string()),
  outcome: importRowOutcomeSchema.nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importRowsQuerySchema = paginationQuerySchema.extend({
  status: importRowStatusSchema.optional(),
});
export type ImportRowsQuery = z.infer<typeof importRowsQuerySchema>;

export const importBatchDetailSchema = importBatchSchema.extend({
  rows: paginatedSchema(importRowSchema),
});
export type ImportBatchDetail = z.infer<typeof importBatchDetailSchema>;

export const importBatchListQuerySchema = paginationQuerySchema.extend({
  type: importTypeSchema.optional(),
  status: importStatusSchema.optional(),
});
export type ImportBatchListQuery = z.infer<typeof importBatchListQuerySchema>;

export const importBatchListSchema = paginatedSchema(importBatchSchema);

/**
 * One spreadsheet row after normalisation, validated with the same field rules as
 * `POST /students` and `POST /teachers`. The class and department are names here; the API
 * resolves them to IDs.
 */
export const studentImportRowSchema = createStudentRequestSchema
  .omit({ classId: true, departmentId: true })
  .extend({
    className: z.string().trim().min(1, 'Required.'),
    departmentName: z
      .string()
      .trim()
      .nullish()
      .transform((value) => (value ? value : null)),
  });
export type StudentImportRow = z.infer<typeof studentImportRowSchema>;

export const teacherImportRowSchema = createTeacherRequestSchema;
export type TeacherImportRow = z.infer<typeof teacherImportRowSchema>;
