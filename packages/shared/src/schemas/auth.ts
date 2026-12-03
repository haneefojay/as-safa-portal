import { z } from 'zod';
import {
  basicPasswordProblems,
  PASSWORD_MAX_LENGTH,
  PASSWORD_PROBLEM_MESSAGES,
} from '../password.js';
import { Role } from '../roles.js';

export const roleSchema = z.enum(Role);

export const loginRequestSchema = z.object({
  loginId: z.string().trim().min(1, 'Enter your Login ID.').max(100),
  // No rules beyond presence: the user may still have a 6-character generated password.
  password: z.string().min(1, 'Enter your password.').max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/**
 * Change password (first login and later). Rules that need the user's Login ID or the current
 * password are checked by the API with `newPasswordProblems()`; the web form can call it too.
 */
export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(200),
    newPassword: z.string().max(PASSWORD_MAX_LENGTH + 1),
    confirmPassword: z.string().max(PASSWORD_MAX_LENGTH + 1),
  })
  .superRefine((value, ctx) => {
    for (const problem of basicPasswordProblems(value.newPassword)) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: PASSWORD_PROBLEM_MESSAGES[problem],
      });
    }
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The two passwords do not match.',
      });
    }
  });
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const authUserSchema = z.object({
  id: z.uuid(),
  role: roleSchema,
  displayName: z.string(),
  mustChangePassword: z.boolean(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const loginResponseSchema = z.object({ user: authUserSchema });
export type LoginResponse = z.infer<typeof loginResponseSchema>;

/** Role-specific summary for `GET /auth/me`. Class arrives with enrollments (BE-2.4). */
export const meProfileSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('STUDENT'),
    firstName: z.string(),
    middleName: z.string().nullable(),
    lastName: z.string(),
    admissionNumber: z.string(),
    className: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('TEACHER'),
    firstName: z.string(),
    lastName: z.string(),
    teacherNumber: z.string(),
  }),
  z.object({ kind: z.literal('ADMIN') }),
]);
export type MeProfile = z.infer<typeof meProfileSchema>;

export const meResponseSchema = z.object({
  user: authUserSchema.extend({ loginId: z.string() }),
  profile: meProfileSchema,
});
export type MeResponse = z.infer<typeof meResponseSchema>;
