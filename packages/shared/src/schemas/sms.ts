import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';

// ------------------------------------------------- BE-6.1 SMS log (ADR-0013)

export const SMS_KINDS = ['RESULTS_LINK', 'ANNOUNCEMENT'] as const;
export const smsKindSchema = z.enum(SMS_KINDS);
export type SmsKind = z.infer<typeof smsKindSchema>;

/**
 * PENDING (written) → QUEUED (job added) → SENT (provider accepted) → DELIVERED (report
 * received, not always available); FAILED after the last retry; UNDELIVERABLE for an invalid
 * number or another permanent provider error.
 */
export const SMS_STATUSES = [
  'PENDING',
  'QUEUED',
  'SENT',
  'DELIVERED',
  'FAILED',
  'UNDELIVERABLE',
] as const;
export const smsStatusSchema = z.enum(SMS_STATUSES);
export type SmsStatus = z.infer<typeof smsStatusSchema>;

export const smsEncodingSchema = z.enum(['GSM7', 'UCS2']);

/** `GET /sms-logs` filters. Dates are ISO 8601; `to` is exclusive. Newest first. */
export const smsLogQuerySchema = paginationQuerySchema.pick({ page: true, pageSize: true }).extend({
  kind: smsKindSchema.optional(),
  sourceId: z.uuid().optional(),
  status: smsStatusSchema.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type SmsLogQuery = z.infer<typeof smsLogQuerySchema>;

/** The text placed where a parent link token was, in every Admin view of a results text. */
export const MASKED_TOKEN = '•••';

export const smsLogItemSchema = z.object({
  id: z.uuid(),
  kind: smsKindSchema,
  /** Publication id (RESULTS_LINK) or announcement id (ANNOUNCEMENT). */
  sourceId: z.uuid(),
  /** RESULTS_LINK only: the student the link is for ("Surname Firstname"). */
  studentName: z.string().nullable(),
  /** RESULTS_LINK only: their enrollment, to resend the link after the phone is corrected (FE-6.2). */
  enrollmentId: z.uuid().nullable(),
  /** RESULTS_LINK only: the publication's class and term, to open the student's results (FE-6.2). */
  classId: z.uuid().nullable(),
  termId: z.uuid().nullable(),
  /** Masked: `+234803****567`. */
  phone: z.string(),
  /** RESULTS_LINK: the token is replaced with `•••`. */
  message: z.string(),
  segments: z.number().int(),
  status: smsStatusSchema,
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  createdAt: z.iso.datetime(),
  queuedAt: z.iso.datetime().nullable(),
  sentAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  failedAt: z.iso.datetime().nullable(),
});
export type SmsLogItem = z.infer<typeof smsLogItemSchema>;

export const smsLogListSchema = paginatedSchema(smsLogItemSchema);
export type SmsLogList = z.infer<typeof smsLogListSchema>;

/** `GET /sms-logs/summary?kind=&sourceId=` */
export const smsLogSummaryQuerySchema = z.object({
  kind: smsKindSchema.optional(),
  sourceId: z.uuid().optional(),
});
export type SmsLogSummaryQuery = z.infer<typeof smsLogSummaryQuerySchema>;

export const smsStatusCountsSchema = z.object({
  pending: z.number().int(),
  queued: z.number().int(),
  sent: z.number().int(),
  delivered: z.number().int(),
  failed: z.number().int(),
  undeliverable: z.number().int(),
  total: z.number().int(),
});
export type SmsStatusCounts = z.infer<typeof smsStatusCountsSchema>;

/** `POST /sms-logs/retry-failed`: re-queue every FAILED text of one publish or announcement. */
export const smsRetryFailedRequestSchema = z.object({
  kind: smsKindSchema,
  sourceId: z.uuid(),
});
export type SmsRetryFailedRequest = z.infer<typeof smsRetryFailedRequestSchema>;

export const smsRetryFailedResponseSchema = z.object({ requeued: z.number().int() });
export type SmsRetryFailedResponse = z.infer<typeof smsRetryFailedResponseSchema>;

/** `GET /sms/balance`: null when the provider cannot report it (the Fake provider). */
export const smsBalanceSchema = z.object({
  balance: z
    .object({
      /** Units or money, as the provider reports it. */
      amount: z.number(),
      unit: z.string(),
    })
    .nullable(),
});
export type SmsBalance = z.infer<typeof smsBalanceSchema>;

// ------------------------------------------------- BE-6.3 publish texts

/**
 * Parent texts of the current published version (`GET …/publication`). `pending` counts PENDING
 * and QUEUED; `skipped` counts students of this version whose parent phone is not a valid
 * Nigerian mobile number (no text written).
 */
export const publicationSmsSchema = z.object({
  pending: z.number().int(),
  sent: z.number().int(),
  delivered: z.number().int(),
  failed: z.number().int(),
  undeliverable: z.number().int(),
  skipped: z.number().int(),
});
export type PublicationSms = z.infer<typeof publicationSmsSchema>;

export const publishSmsReasonSchema = z.enum(['RESULTS', 'POSITION']);
export type PublishSmsReason = z.infer<typeof publishSmsReasonSchema>;

/**
 * `GET /classes/:classId/terms/:termId/publication/sms-preview` (BE-6.3, ADR-0020): who the next
 * publish would text and roughly what it costs. First publish: one text per student. Republish:
 * students whose results changed (`updated`) and students never texted for this class and term
 * (`firstTime`).
 */
export const publishSmsPreviewSchema = z.object({
  /** Texts the next publish would send: `updated + firstTime`. */
  recipients: z.number().int(),
  /** Republish: students whose results changed ("updated" template). */
  updated: z.number().int(),
  /** Students texted for the first time for this class and term ("ready" template). */
  firstTime: z.number().int(),
  changedStudents: z.array(
    z.object({ enrollmentId: z.uuid(), name: z.string(), reason: publishSmsReasonSchema }),
  ),
  /** Students who would get a text but whose parent phone is not a valid mobile number. */
  skipped: z.array(z.object({ enrollmentId: z.uuid(), name: z.string() })),
  /** Of the longest message (longest first name, real link length). */
  encoding: smsEncodingSchema,
  segments: z.number().int(),
  /** Sum over recipients of the parts of their message. */
  estimatedUnits: z.number().int(),
  /** The "updated" message when anyone is updated, otherwise the "ready" one. */
  sampleMessage: z.string(),
  warnings: z.array(z.string()),
});
export type PublishSmsPreview = z.infer<typeof publishSmsPreviewSchema>;
