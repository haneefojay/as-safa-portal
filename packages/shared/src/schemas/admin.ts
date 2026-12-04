import { z } from 'zod';
import { adminUsernameSchema } from '../login-id.js';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';

export const userStatusSchema = z.enum(['ACTIVE', 'REVOKED']);

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(80, 'Use at most 80 characters.');

export const createAdminRequestSchema = z.object({
  username: adminUsernameSchema,
  displayName: displayNameSchema,
});
export type CreateAdminRequest = z.infer<typeof createAdminRequestSchema>;

export const updateAdminRequestSchema = z.object({ displayName: displayNameSchema });
export type UpdateAdminRequest = z.infer<typeof updateAdminRequestSchema>;

export const adminListQuerySchema = paginationQuerySchema.extend({
  status: userStatusSchema.optional(),
});
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;

export const adminSchema = z.object({
  id: z.uuid(),
  /** The Login ID, uppercased. */
  username: z.string(),
  displayName: z.string(),
  status: userStatusSchema,
  mustChangePassword: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Admin = z.infer<typeof adminSchema>;

export const adminListSchema = paginatedSchema(adminSchema);

/** The only response that carries the generated password (shown once). */
export const adminWithPasswordSchema = z.object({
  admin: adminSchema,
  temporaryPassword: z.string(),
});
export type AdminWithPassword = z.infer<typeof adminWithPasswordSchema>;

/** Response of every reset-password endpoint. */
export const temporaryPasswordSchema = z.object({ temporaryPassword: z.string() });
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;
