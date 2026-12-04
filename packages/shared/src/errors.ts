import { z } from 'zod';

/**
 * Error codes returned in `error.code` (ADR-0004). The web app maps them to friendly
 * messages. Feature phases add their own codes here.
 */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  LOCKED: 'LOCKED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  // Auth (BE-1)
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_TEMPORARILY_LOCKED: 'ACCOUNT_TEMPORARILY_LOCKED',
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  CSRF_REJECTED: 'CSRF_REJECTED',
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  WEAK_PASSWORD: 'WEAK_PASSWORD',
  // Users (BE-1)
  ADMIN_LIMIT_REACHED: 'ADMIN_LIMIT_REACHED',
  DUPLICATE_FIELD: 'DUPLICATE_FIELD',
  CANNOT_REVOKE_SELF: 'CANNOT_REVOKE_SELF',
  INVALID_FILE: 'INVALID_FILE',
  // Academic structure (BE-2)
  NO_CURRENT_SESSION: 'NO_CURRENT_SESSION',
  TERM_DATES_MISSING: 'TERM_DATES_MISSING',
  SUBJECT_HAS_RESULTS: 'SUBJECT_HAS_RESULTS',
  SUBJECT_GROUP_CONFLICT: 'SUBJECT_GROUP_CONFLICT',
  SUBJECTS_DERIVED_FOR_CLASS: 'SUBJECTS_DERIVED_FOR_CLASS',
  ASSIGNMENT_CONFLICT: 'ASSIGNMENT_CONFLICT',
  ENROLLMENT_HAS_RESULTS: 'ENROLLMENT_HAS_RESULTS',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const errorDetailSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(errorDetailSchema).optional(),
    requestId: z.string().optional(),
  }),
});

export type ErrorDetail = z.infer<typeof errorDetailSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
