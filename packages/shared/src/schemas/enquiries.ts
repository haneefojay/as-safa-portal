import { z } from 'zod';
import { CLASS_LEVELS } from '../academic.js';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';
import { nigerianMobileSchema } from './student.js';

// ------------------------------------------------------------------ BE-8.2 admissions enquiries

export const ENQUIRY_MESSAGE_MAX = 1000;
/** BE-8.2: at most 5 enquiries per IP per hour. */
export const ENQUIRY_RATE_LIMIT = 5;
export const ENQUIRY_RATE_WINDOW_SECONDS = 60 * 60;
/** Security doc: enquiries are deleted 12 months after they arrive. */
export const ENQUIRY_RETENTION_MONTHS = 12;

export const enquiryStatusSchema = z.enum(['NEW', 'CONTACTED', 'CLOSED']);
export type EnquiryStatus = z.infer<typeof enquiryStatusSchema>;

/** The school section a family asks about. Levels, not class names, which are internal. */
export const enquiryClassOfInterestSchema = z.enum(CLASS_LEVELS);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .nullish()
    .transform((value) => (value ? value : null));

/** `POST /public/enquiries` from the website form. */
export const enquiryCreateSchema = z.object({
  parentName: z
    .string()
    .trim()
    .min(2, 'Type your name.')
    .max(100, 'Use at most 100 characters.')
    .transform((value) => value.replace(/\s+/g, ' ')),
  phone: nigerianMobileSchema,
  /** Optional; shown to Admins only and never used to send anything (Haneef, 13 Dec 2026). */
  email: z
    .string()
    .trim()
    .max(120, 'Use at most 120 characters.')
    .nullish()
    .transform((value) => (value ? value.toLowerCase() : null))
    .pipe(z.email('Check the email address.').nullable()),
  childName: optionalText(100),
  classOfInterest: enquiryClassOfInterestSchema.nullish().transform((value) => value ?? null),
  message: z
    .string()
    .trim()
    .min(1, 'Type a message.')
    .max(
      ENQUIRY_MESSAGE_MAX,
      `Use at most ${ENQUIRY_MESSAGE_MAX.toLocaleString('en-NG')} characters.`,
    ),
  /** Honeypot: hidden from people, so a value means a bot. Accepted and dropped. */
  website: z.string().max(500).optional(),
});
export type EnquiryCreateRequest = z.input<typeof enquiryCreateSchema>;
export type EnquiryCreate = z.output<typeof enquiryCreateSchema>;

/** The public reply says nothing about what was stored (honeypot submissions get the same). */
export const enquiryReceivedSchema = z.object({ received: z.literal(true) });
export type EnquiryReceived = z.infer<typeof enquiryReceivedSchema>;

export const enquirySchema = z.object({
  id: z.uuid(),
  parentName: z.string(),
  /** E.164 */
  phone: z.string(),
  email: z.string().nullable(),
  childName: z.string().nullable(),
  classOfInterest: enquiryClassOfInterestSchema.nullable(),
  message: z.string(),
  status: enquiryStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Enquiry = z.infer<typeof enquirySchema>;

export const enquiryListQuerySchema = paginationQuerySchema
  .pick({ page: true, pageSize: true })
  .extend({ status: enquiryStatusSchema.optional() });
export type EnquiryListQuery = z.infer<typeof enquiryListQuerySchema>;

export const enquiryListSchema = paginatedSchema(enquirySchema);
export type EnquiryList = z.infer<typeof enquiryListSchema>;

export const enquiryUpdateSchema = z.object({ status: enquiryStatusSchema });
export type EnquiryUpdate = z.infer<typeof enquiryUpdateSchema>;
