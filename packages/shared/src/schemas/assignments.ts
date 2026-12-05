import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import {
  booleanQuerySchema,
  classLevelSchema,
  sessionSummarySchema,
  termSchema,
} from './academic.js';

// ------------------------------------------------------------- BE-2.3 teaching assignments

export const teachingAssignmentSchema = z.object({
  id: z.uuid(),
  teacherId: z.uuid(),
  teacherName: z.string(),
  teacherNumber: z.string(),
  classId: z.uuid(),
  className: z.string(),
  subjectId: z.uuid(),
  subjectName: z.string(),
  sessionId: z.uuid(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type TeachingAssignment = z.infer<typeof teachingAssignmentSchema>;

export const teachingAssignmentListQuerySchema = paginationQuerySchema.extend({
  sessionId: z.uuid().optional(),
  teacherId: z.uuid().optional(),
  classId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  active: booleanQuerySchema.optional(),
});
export type TeachingAssignmentListQuery = z.infer<typeof teachingAssignmentListQuerySchema>;
export const teachingAssignmentListSchema = paginatedSchema(teachingAssignmentSchema);

/** `replace: true` ends another teacher's active assignment for the slot (Q5, Q22). */
export const createTeachingAssignmentRequestSchema = z.object({
  teacherId: z.uuid(),
  classId: z.uuid(),
  subjectId: z.uuid(),
  sessionId: z.uuid(),
  replace: z.boolean().default(false),
});
export type CreateTeachingAssignmentRequest = z.infer<typeof createTeachingAssignmentRequestSchema>;

export const bulkTeachingAssignmentRequestSchema = z.object({
  teacherId: z.uuid(),
  sessionId: z.uuid(),
  items: z
    .array(z.object({ classId: z.uuid(), subjectId: z.uuid() }))
    .min(1)
    .max(50)
    .refine(
      (items) => new Set(items.map((i) => `${i.classId}:${i.subjectId}`)).size === items.length,
      'Each class and subject only once.',
    ),
  replace: z.boolean().default(false),
});
export type BulkTeachingAssignmentRequest = z.infer<typeof bulkTeachingAssignmentRequestSchema>;

export const teachingAssignmentItemsSchema = z.object({ items: z.array(teachingAssignmentSchema) });
export type TeachingAssignmentItems = z.infer<typeof teachingAssignmentItemsSchema>;

export const classTeacherSchema = z.object({
  id: z.uuid(),
  teacherId: z.uuid(),
  teacherName: z.string(),
  teacherNumber: z.string(),
  classId: z.uuid(),
  className: z.string(),
  sessionId: z.uuid(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type ClassTeacher = z.infer<typeof classTeacherSchema>;

/** `teacherId: null` ends the current class teacher without naming a new one. */
export const setClassTeacherRequestSchema = z.object({
  teacherId: z.uuid().nullable(),
  sessionId: z.uuid(),
});
export type SetClassTeacherRequest = z.infer<typeof setClassTeacherRequestSchema>;

export const setClassTeacherResponseSchema = z.object({
  classTeacher: classTeacherSchema.nullable(),
});
export type SetClassTeacherResponse = z.infer<typeof setClassTeacherResponseSchema>;

export const handoverRequestSchema = z.object({ toTeacherId: z.uuid(), sessionId: z.uuid() });
export type HandoverRequest = z.infer<typeof handoverRequestSchema>;

export const handoverResponseSchema = z.object({
  teachingAssignments: z.number().int(),
  classTeacherRoles: z.number().int(),
});
export type HandoverResponse = z.infer<typeof handoverResponseSchema>;

// ------------------------------------------------------------------- the teacher's own view

export const myAssignmentSchema = z.object({
  id: z.uuid(),
  classId: z.uuid(),
  className: z.string(),
  classLevel: classLevelSchema,
  subjectId: z.uuid(),
  subjectName: z.string(),
  /** Students offering the subject in the class this session, not counting withdrawn students. */
  studentCount: z.number().int(),
  /** Score completion for the active term. Filled in BE-4; null until then. */
  completion: z.object({ entered: z.number().int(), total: z.number().int() }).nullable(),
});
export type MyAssignment = z.infer<typeof myAssignmentSchema>;

/**
 * Q28: a past term an Admin reopened for corrections (`editableUntil` in the future, not
 * published) in a class where this teacher teaches a subject or is the class teacher.
 */
export const myEditWindowSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  term: z.object({ id: z.uuid(), name: z.string(), sessionName: z.string() }),
  editableUntil: z.string(),
  /** The subjects this teacher may correct scores for. */
  subjects: z.array(z.object({ subjectId: z.uuid(), subjectName: z.string() })),
  /** True when this teacher may also correct the class teacher's comments. */
  isClassTeacher: z.boolean(),
});
export type MyEditWindow = z.infer<typeof myEditWindowSchema>;

export const myAssignmentsSchema = z.object({
  session: sessionSummarySchema.nullable(),
  activeTerm: termSchema.nullable(),
  items: z.array(myAssignmentSchema),
  editWindows: z.array(myEditWindowSchema),
});
export type MyAssignments = z.infer<typeof myAssignmentsSchema>;

export const myClassTeacherSchema = z.object({
  session: sessionSummarySchema.nullable(),
  items: z.array(
    z.object({
      classId: z.uuid(),
      className: z.string(),
      classLevel: classLevelSchema,
      studentCount: z.number().int(),
    }),
  ),
});
export type MyClassTeacher = z.infer<typeof myClassTeacherSchema>;

/**
 * `GET /me/classes/:classId/students`: the teacher's read-only class list (FE-2.5). Names and
 * Admission Numbers only (ADR-0007: no phone numbers, addresses or dates of birth).
 */
export const myClassStudentsSchema = z.object({
  classId: z.uuid(),
  className: z.string(),
  sessionId: z.uuid(),
  items: z.array(
    z.object({
      studentId: z.uuid(),
      admissionNumber: z.string(),
      firstName: z.string(),
      middleName: z.string().nullable(),
      lastName: z.string(),
    }),
  ),
});
export type MyClassStudents = z.infer<typeof myClassStudentsSchema>;

// ------------------------------------------------- BE-7.2 copy assignments to a new session

export const copyAssignmentsRequestSchema = z.object({ fromSessionId: z.uuid() });
export type CopyAssignmentsRequest = z.infer<typeof copyAssignmentsRequestSchema>;

export const COPY_ASSIGNMENT_SKIP_REASONS = [
  'TEACHER_LEFT',
  'CLASS_INACTIVE',
  'SUBJECT_NOT_IN_CLASS',
  'ALREADY_ASSIGNED',
] as const;

export const copyAssignmentsResponseSchema = z.object({
  teachingAssignmentsCopied: z.number().int(),
  classTeachersCopied: z.number().int(),
  skipped: z.array(
    z.object({
      kind: z.enum(['TEACHING', 'CLASS_TEACHER']),
      className: z.string(),
      subjectName: z.string().nullable(),
      teacherName: z.string(),
      reason: z.enum(COPY_ASSIGNMENT_SKIP_REASONS),
    }),
  ),
});
export type CopyAssignmentsResponse = z.infer<typeof copyAssignmentsResponseSchema>;
