import { z } from 'zod';
import { ageOn, isIsoDate, todayInLagos } from '../dates.js';
import { admissionNumberSchema } from '../login-id.js';
import { NIGERIAN_STATES } from '../nigerian-states.js';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { normaliseNigerianPhone } from '../phone.js';
import { enrollmentSchema } from './enrollments.js';

export const MIN_STUDENT_AGE = 1;
export const MAX_STUDENT_AGE = 25;

export const personNameSchema = z
  .string()
  .trim()
  .min(1, 'Required.')
  .max(50, 'Use at most 50 characters.')
  .regex(/^[\p{L}][\p{L} .'-]*$/u, 'Use letters, spaces, hyphens and apostrophes only.')
  .transform((value) => value.replace(/\s+/g, ' '));

/** The school's "Student ID" (`studentNumber` in code). Stored uppercased. */
export const studentNumberSchema = z
  .string()
  .trim()
  .min(1, 'Required.')
  .max(30, 'Use at most 30 characters.')
  .regex(/^[A-Za-z0-9/ .-]+$/, 'Use only letters, digits, spaces, ".", "-" and "/".')
  .transform((value) => value.toUpperCase());

/** Nigerian mobile, any common format in, E.164 out. */
export const nigerianMobileSchema = z
  .string()
  .trim()
  .min(1, 'Required.')
  .transform((value, ctx) => {
    const e164 = normaliseNigerianPhone(value);
    if (!e164) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a Nigerian mobile number, e.g. 0803 123 4567.',
      });
      return z.NEVER;
    }
    return e164;
  });

/** Date of birth `YYYY-MM-DD`: a real date, not in the future, age 1–25 today (Lagos). */
export const dateOfBirthSchema = z
  .string()
  .trim()
  .refine(isIsoDate, 'Use a valid date (YYYY-MM-DD).')
  .refine((value) => value <= todayInLagos(), 'Date of birth cannot be in the future.')
  .refine((value) => {
    const age = ageOn(value, todayInLagos());
    return age >= MIN_STUDENT_AGE && age <= MAX_STUDENT_AGE;
  }, `Age must be between ${MIN_STUDENT_AGE} and ${MAX_STUDENT_AGE}.`);

export const residencySchema = z.enum(['DAY', 'BOARDING']);
export const studentStatusSchema = z.enum(['ACTIVE', 'GRADUATED', 'WITHDRAWN']);

const studentFields = {
  studentNumber: studentNumberSchema,
  admissionNumber: admissionNumberSchema,
  firstName: personNameSchema,
  middleName: personNameSchema.nullish().or(z.literal('').transform(() => null)),
  lastName: personNameSchema,
  dateOfBirth: dateOfBirthSchema,
  parentPhone: nigerianMobileSchema,
  homeAddress: z.string().trim().min(3, 'Required.').max(300, 'Use at most 300 characters.'),
  stateOfOrigin: z.enum(NIGERIAN_STATES, 'Choose a state.'),
  residency: residencySchema,
};

/**
 * Brief §5.3 fields plus the class (BE-2.4): the student is enrolled in that class for the
 * current session in the same transaction. `departmentId` is required for SS classes.
 */
export const createStudentRequestSchema = z.object({
  ...studentFields,
  middleName: studentFields.middleName.default(null),
  residency: residencySchema.default('DAY'),
  classId: z.uuid('Choose a class.'),
  departmentId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});
export type CreateStudentRequest = z.infer<typeof createStudentRequestSchema>;

export const updateStudentRequestSchema = z
  .object(studentFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'Change at least one field.',
  );
export type UpdateStudentRequest = z.infer<typeof updateStudentRequestSchema>;

export const studentListQuerySchema = paginationQuerySchema.extend({
  status: studentStatusSchema.optional(),
  /** Class, department and class name are read from the enrollment in this session (default: current). */
  sessionId: z.uuid().optional(),
  classId: z.uuid().optional(),
  departmentId: z.uuid().optional(),
});
export type StudentListQuery = z.infer<typeof studentListQuerySchema>;

const accountSchema = z.object({
  status: z.enum(['ACTIVE', 'REVOKED']),
  mustChangePassword: z.boolean(),
  lastLoginAt: z.string().nullable(),
});

/** Full profile (Admins; the student's own profile omits `account`). */
export const studentSchema = z.object({
  id: z.uuid(),
  studentNumber: z.string(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  dateOfBirth: z.string(),
  age: z.number().int(),
  parentPhone: z.string(),
  homeAddress: z.string(),
  stateOfOrigin: z.string(),
  residency: residencySchema,
  status: studentStatusSchema,
  hasPhoto: z.boolean(),
  /** The enrollment in the current session, if any. */
  currentEnrollment: enrollmentSchema.nullable(),
  account: accountSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Student = z.infer<typeof studentSchema>;

/** List rows carry a masked phone only (security doc: no full phone numbers in lists). */
export const studentListItemSchema = z.object({
  id: z.uuid(),
  studentNumber: z.string(),
  admissionNumber: z.string(),
  firstName: z.string(),
  middleName: z.string().nullable(),
  lastName: z.string(),
  parentPhoneMasked: z.string(),
  status: studentStatusSchema,
  className: z.string().nullable(),
});
export type StudentListItem = z.infer<typeof studentListItemSchema>;

export const studentListSchema = paginatedSchema(studentListItemSchema);

export const studentWithPasswordSchema = z.object({
  student: studentSchema,
  temporaryPassword: z.string(),
});
export type StudentWithPassword = z.infer<typeof studentWithPasswordSchema>;

export const ownStudentProfileSchema = studentSchema.omit({ account: true });
export type OwnStudentProfile = z.infer<typeof ownStudentProfileSchema>;
