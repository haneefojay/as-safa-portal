import { z } from 'zod';
import { teacherNumberSchema } from '../login-id.js';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { nigerianMobileSchema, personNameSchema } from './student.js';

export const teacherStatusSchema = z.enum(['ACTIVE', 'LEFT']);

/** Brief §5.4: first and last name only, phone, plus the Teacher ID login (ADR-0006). */
const teacherFields = {
  teacherNumber: teacherNumberSchema,
  firstName: personNameSchema,
  lastName: personNameSchema,
  phone: nigerianMobileSchema,
};

export const createTeacherRequestSchema = z.object(teacherFields);
export type CreateTeacherRequest = z.infer<typeof createTeacherRequestSchema>;

export const updateTeacherRequestSchema = z
  .object(teacherFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateTeacherRequest = z.infer<typeof updateTeacherRequestSchema>;

export const teacherListQuerySchema = paginationQuerySchema.extend({
  status: teacherStatusSchema.optional(),
});
export type TeacherListQuery = z.infer<typeof teacherListQuerySchema>;

export const teacherSchema = z.object({
  id: z.uuid(),
  /** The Teacher ID (the Login ID), uppercased. */
  teacherNumber: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string(),
  status: teacherStatusSchema,
  /** Active teaching assignments in the current session. */
  assignments: z.array(
    z.object({
      id: z.uuid(),
      classId: z.uuid(),
      className: z.string(),
      subjectId: z.uuid(),
      subjectName: z.string(),
    }),
  ),
  /** Classes this teacher is class teacher of in the current session. */
  classTeacherOf: z.array(z.object({ classId: z.uuid(), className: z.string() })),
  /** When the teacher's report card signature was last set; null = none on file. */
  signatureUpdatedAt: z.string().nullable(),
  account: z.object({
    status: z.enum(['ACTIVE', 'REVOKED']),
    mustChangePassword: z.boolean(),
    lastLoginAt: z.string().nullable(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Teacher = z.infer<typeof teacherSchema>;

/** List rows carry a masked phone only (security doc). */
export const teacherListItemSchema = z.object({
  id: z.uuid(),
  teacherNumber: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  phoneMasked: z.string(),
  status: teacherStatusSchema,
});
export type TeacherListItem = z.infer<typeof teacherListItemSchema>;

export const teacherListSchema = paginatedSchema(teacherListItemSchema);

export const teacherWithPasswordSchema = z.object({
  teacher: teacherSchema,
  temporaryPassword: z.string(),
});
export type TeacherWithPassword = z.infer<typeof teacherWithPasswordSchema>;

export const ownTeacherProfileSchema = teacherSchema.omit({ account: true });
export type OwnTeacherProfile = z.infer<typeof ownTeacherProfileSchema>;
