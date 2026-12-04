import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { roleSchema } from './auth.js';

/** `GET /audit-logs` filters (BE-1.2). Dates are ISO 8601; `to` is exclusive. */
export const auditLogQuerySchema = paginationQuerySchema.extend({
  actorUserId: z.uuid().optional(),
  action: z.string().trim().min(1).max(100).optional(),
  entityType: z.string().trim().min(1).max(50).optional(),
  entityId: z.string().trim().min(1).max(100).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogEntrySchema = z.object({
  id: z.uuid(),
  at: z.string(),
  actor: z.object({ id: z.uuid(), role: roleSchema, displayName: z.string() }).nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  /** Who or what the entry is about, e.g. "Aisha Bello (ASA/2026/001)"; null if gone or unnamed. */
  entityLabel: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  meta: z.unknown().nullable(),
  ip: z.string().nullable(),
  requestId: z.string().nullable(),
});
export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;

export const auditLogListSchema = paginatedSchema(auditLogEntrySchema);
export type AuditLogList = z.infer<typeof auditLogListSchema>;
