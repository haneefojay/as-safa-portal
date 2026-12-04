import { z } from 'zod';
import { classLevelSchema, forceSchema } from './academic.js';

// ------------------------------------------------------ BE-2.4 enrollments and SS subjects

export const enrollmentSchema = z.object({
  id: z.uuid(),
  studentId: z.uuid(),
  sessionId: z.uuid(),
  sessionName: z.string(),
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  departmentId: z.uuid().nullable(),
  departmentName: z.string().nullable(),
  status: z.enum(['ACTIVE', 'COMPLETED']),
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

/** `departmentId` is required for SS classes and not allowed for other classes. */
export const createEnrollmentRequestSchema = z.object({
  studentId: z.uuid(),
  sessionId: z.uuid(),
  classId: z.uuid(),
  departmentId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});
export type CreateEnrollmentRequest = z.infer<typeof createEnrollmentRequestSchema>;

export const updateEnrollmentRequestSchema = z
  .object({ classId: z.uuid(), departmentId: z.uuid().nullable() })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateEnrollmentRequest = z.infer<typeof updateEnrollmentRequestSchema>;

export const classStudentSchema = z.object({
  enrollmentId: z.uuid(),
  studentId: z.uuid(),
  studentNumber: z.string(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  studentStatus: z.enum(['ACTIVE', 'GRADUATED', 'WITHDRAWN']),
  departmentId: z.uuid().nullable(),
  departmentName: z.string().nullable(),
  /** SS: number of subjects chosen. Other classes: null (all class subjects). */
  subjectCount: z.number().int().nullable(),
});
export type ClassStudent = z.infer<typeof classStudentSchema>;

/** Bounded by the size of one class, so not paginated. */
export const classStudentListSchema = z.object({
  classId: z.uuid(),
  sessionId: z.uuid(),
  items: z.array(classStudentSchema),
});
export type ClassStudentList = z.infer<typeof classStudentListSchema>;

const offeredSubjectSchema = z.object({
  subjectId: z.uuid(),
  name: z.string(),
  code: z.string().nullable(),
  sortOrder: z.number().int(),
  groupId: z.uuid().nullable(),
});
export type OfferedSubject = z.infer<typeof offeredSubjectSchema>;

const groupRuleSchema = z.object({ id: z.uuid(), name: z.string(), subjectIds: z.array(z.uuid()) });

export const groupWarningSchema = z.object({
  groupId: z.uuid(),
  groupName: z.string(),
  message: z.string(),
});
export type GroupWarning = z.infer<typeof groupWarningSchema>;

/**
 * `GET /enrollments/:id/subjects`. SS: what the student offers, what is available and the
 * choose-one groups. Other classes: `derived: true` and every class subject (read only).
 */
export const enrollmentSubjectsSchema = z.object({
  enrollmentId: z.uuid(),
  classLevel: classLevelSchema,
  derived: z.boolean(),
  offered: z.array(offeredSubjectSchema),
  available: z.array(offeredSubjectSchema),
  groups: z.array(groupRuleSchema),
  warnings: z.array(groupWarningSchema),
});
export type EnrollmentSubjects = z.infer<typeof enrollmentSubjectsSchema>;

const subjectIdsSchema = z
  .array(z.uuid())
  .max(30)
  .refine((ids) => new Set(ids).size === ids.length, 'Each subject only once.');

export const setEnrollmentSubjectsRequestSchema = z.object({
  subjectIds: subjectIdsSchema,
  force: forceSchema,
});
export type SetEnrollmentSubjectsRequest = z.infer<typeof setEnrollmentSubjectsRequestSchema>;

export const copyPreviousSubjectsRequestSchema = z
  .object({ force: forceSchema })
  .default({ force: false });
export type CopyPreviousSubjectsRequest = z.infer<typeof copyPreviousSubjectsRequestSchema>;

export const subjectMatrixSchema = z.object({
  classId: z.uuid(),
  sessionId: z.uuid(),
  subjects: z.array(offeredSubjectSchema),
  groups: z.array(groupRuleSchema),
  rows: z.array(
    z.object({
      enrollmentId: z.uuid(),
      studentId: z.uuid(),
      admissionNumber: z.string(),
      firstName: z.string(),
      middleName: z.string().nullable(),
      lastName: z.string(),
      departmentName: z.string().nullable(),
      subjectIds: z.array(z.uuid()),
      /**
       * The student's subjects from their previous session that this class still offers, for
       * "Copy previous session" (FE-2.3). Empty when there is no earlier enrollment or nothing
       * carries over.
       */
      previousSubjectIds: z.array(z.uuid()),
      warnings: z.array(groupWarningSchema),
    }),
  ),
});
export type SubjectMatrix = z.infer<typeof subjectMatrixSchema>;

export const updateSubjectMatrixRequestSchema = z.object({
  sessionId: z.uuid(),
  rows: z
    .array(z.object({ enrollmentId: z.uuid(), subjectIds: subjectIdsSchema }))
    .min(1)
    .max(200)
    .refine(
      (rows) => new Set(rows.map((row) => row.enrollmentId)).size === rows.length,
      'Each student only once.',
    ),
  force: forceSchema,
});
export type UpdateSubjectMatrixRequest = z.infer<typeof updateSubjectMatrixRequestSchema>;
