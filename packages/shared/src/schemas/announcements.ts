import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { countSegments, toGsmSafe } from '../sms.js';
import { smsEncodingSchema, smsStatusCountsSchema } from './sms.js';

// ------------------------------------------------------------- BE-6.4 announcements

/** Brief: at most 640 characters, and at most 4 SMS units once made GSM-safe. */
export const ANNOUNCEMENT_MAX_CHARACTERS = 640;
export const ANNOUNCEMENT_MAX_SEGMENTS = 4;
/** The same text sent within this window needs `allowRepeat` (409 DUPLICATE_ANNOUNCEMENT). */
export const ANNOUNCEMENT_REPEAT_WINDOW_MINUTES = 10;

/**
 * Who receives an announcement. Only ALL (parents of every ACTIVE student in the current
 * session) for now; a class filter waits for Q25 and would be added as another `type`.
 */
export const announcementAudienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ALL') }),
]);
export type AnnouncementAudience = z.infer<typeof announcementAudienceSchema>;

const messageSchema = z
  .string()
  .trim()
  .min(1, 'Type a message.')
  .max(ANNOUNCEMENT_MAX_CHARACTERS, `Keep it to ${ANNOUNCEMENT_MAX_CHARACTERS} characters.`);

/** `POST /announcements/preview`: any length up to 640, so the form can show the units. */
export const announcementPreviewRequestSchema = z.object({
  message: messageSchema,
  audience: announcementAudienceSchema,
});
export type AnnouncementPreviewRequest = z.infer<typeof announcementPreviewRequestSchema>;

export const announcementPreviewSchema = z.object({
  /** The text as it will be sent (curly quotes, dashes and the like replaced). */
  gsmSafeMessage: z.string(),
  characters: z.number().int(),
  encoding: smsEncodingSchema,
  segments: z.number().int(),
  /** Distinct parent phones. */
  recipients: z.number().int(),
  /** segments × recipients */
  estimatedUnits: z.number().int(),
  replacedCharacters: z.array(z.string()),
});
export type AnnouncementPreview = z.infer<typeof announcementPreviewSchema>;

/** `POST /announcements` (with an Idempotency-Key header). */
export const announcementSendRequestSchema = z.object({
  message: messageSchema.refine(
    (message) => countSegments(toGsmSafe(message)).segments <= ANNOUNCEMENT_MAX_SEGMENTS,
    `This message needs more than ${ANNOUNCEMENT_MAX_SEGMENTS} SMS units. Shorten it.`,
  ),
  audience: announcementAudienceSchema,
  /** The recipient count the Admin saw in the preview; 409 RECIPIENTS_CHANGED if it differs. */
  confirmRecipients: z.number().int().min(0),
  /** Send even though the same text went out in the last 10 minutes. */
  allowRepeat: z.boolean().default(false),
});
export type AnnouncementSendRequest = z.input<typeof announcementSendRequestSchema>;
export type AnnouncementSendInput = z.output<typeof announcementSendRequestSchema>;

/** SENDING while any text is PENDING or QUEUED; DONE otherwise. */
export const announcementStatusSchema = z.enum(['SENDING', 'DONE']);
export type AnnouncementStatus = z.infer<typeof announcementStatusSchema>;

export const announcementSchema = z.object({
  id: z.uuid(),
  message: z.string(),
  audience: announcementAudienceSchema,
  segments: z.number().int(),
  recipientCount: z.number().int(),
  createdAt: z.string(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }),
  status: announcementStatusSchema,
  sms: smsStatusCountsSchema,
});
export type Announcement = z.infer<typeof announcementSchema>;

export const announcementListQuerySchema = paginationQuerySchema.pick({
  page: true,
  pageSize: true,
});
export type AnnouncementListQuery = z.infer<typeof announcementListQuerySchema>;

export const announcementListSchema = paginatedSchema(announcementSchema);
export type AnnouncementList = z.infer<typeof announcementListSchema>;
