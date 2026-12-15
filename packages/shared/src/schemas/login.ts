import { z } from 'zod';

/**
 * The login form's schema, on its own so the login page does not load the password rules and
 * the phone library that the other auth schemas need (FE-9.2 bundle budget).
 */
export const loginRequestSchema = z.object({
  loginId: z.string().trim().min(1, 'Enter your Login ID.').max(100),
  // No rules beyond presence: the user may still have a 6-character generated password.
  password: z.string().min(1, 'Enter your password.').max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;
