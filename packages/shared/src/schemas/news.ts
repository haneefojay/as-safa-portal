import { z } from 'zod';
import { paginatedSchema, paginationQuerySchema } from '../pagination.js';

// ------------------------------------------------------------------ BE-8.1 website news

export const NEWS_TITLE_MAX = 120;
export const NEWS_EXCERPT_MAX = 300;
export const NEWS_BODY_MAX = 20_000;
/** Upload limit for news images (BE-8.1); stored as WebP at most 1600 px wide. */
export const NEWS_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const NEWS_IMAGE_MAX_WIDTH = 1600;
/** Posts per page on the public news list. */
export const PUBLIC_NEWS_PAGE_SIZE = 12;

export const newsStatusSchema = z.enum(['DRAFT', 'PUBLISHED']);
export type NewsStatus = z.infer<typeof newsStatusSchema>;

/** Storage key of an image from `POST /news/images` (ADR-0018: UUID file names). */
export const newsImageKeySchema = z
  .string()
  .regex(/^public\/news\/[0-9a-f-]{36}\.webp$/, 'Upload the image again.');

const titleSchema = z
  .string()
  .trim()
  .min(1, 'Type a title.')
  .max(NEWS_TITLE_MAX, `Use at most ${NEWS_TITLE_MAX} characters.`);
const excerptSchema = z
  .string()
  .trim()
  .min(1, 'Type a short summary.')
  .max(NEWS_EXCERPT_MAX, `Use at most ${NEWS_EXCERPT_MAX} characters.`);
/** Raw Markdown; the web app renders and sanitises it. Trailing spaces are kept (line breaks). */
const bodySchema = z
  .string()
  .refine((value) => value.trim().length > 0, 'Write the post.')
  .refine(
    (value) => value.length <= NEWS_BODY_MAX,
    `Use at most ${NEWS_BODY_MAX.toLocaleString('en-NG')} characters.`,
  );

/** `POST /news`: always created as a draft. */
export const newsPostCreateSchema = z.object({
  title: titleSchema,
  excerpt: excerptSchema,
  body: bodySchema,
  coverImageKey: newsImageKeySchema.nullish(),
});
export type NewsPostCreate = z.infer<typeof newsPostCreateSchema>;

/** `PATCH /news/:id`: any field; `coverImageKey: null` removes the cover. */
export const newsPostUpdateSchema = z
  .object({
    title: titleSchema,
    excerpt: excerptSchema,
    body: bodySchema,
    coverImageKey: newsImageKeySchema.nullable(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Change at least one field.');
export type NewsPostUpdate = z.infer<typeof newsPostUpdateSchema>;

/** A post as Admins see it (drafts included). */
export const newsPostSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Follows the title until the first publish; fixed after that so links keep working. */
  slug: z.string(),
  excerpt: z.string(),
  body: z.string(),
  coverImageKey: z.string().nullable(),
  coverImageUrl: z.string().nullable(),
  status: newsStatusSchema,
  /** Set on the first publish and kept on unpublish and republish. */
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  author: z.object({ id: z.uuid(), name: z.string() }),
});
export type NewsPost = z.infer<typeof newsPostSchema>;

export const newsListQuerySchema = paginationQuerySchema
  .pick({ page: true, pageSize: true, q: true })
  .extend({ status: newsStatusSchema.optional() });
export type NewsListQuery = z.infer<typeof newsListQuerySchema>;

/** Admin list items leave out the body. */
export const newsListItemSchema = newsPostSchema.omit({ body: true });
export type NewsListItem = z.infer<typeof newsListItemSchema>;
export const newsListSchema = paginatedSchema(newsListItemSchema);
export type NewsList = z.infer<typeof newsListSchema>;

/** `POST /news/images` → the key to save on a post and the public URL to show or embed. */
export const newsImageSchema = z.object({ key: z.string(), url: z.string() });
export type NewsImage = z.infer<typeof newsImageSchema>;

// Public (website) shapes: published posts only, no ids, no author account details.

export const publicNewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(PUBLIC_NEWS_PAGE_SIZE),
});
export type PublicNewsQuery = z.infer<typeof publicNewsQuerySchema>;

export const publicNewsSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string(),
  coverImageUrl: z.string().nullable(),
  publishedAt: z.string(),
  updatedAt: z.string(),
});
export type PublicNewsSummary = z.infer<typeof publicNewsSummarySchema>;

export const publicNewsListSchema = paginatedSchema(publicNewsSummarySchema);
export type PublicNewsList = z.infer<typeof publicNewsListSchema>;

export const publicNewsPostSchema = publicNewsSummarySchema.extend({ body: z.string() });
export type PublicNewsPost = z.infer<typeof publicNewsPostSchema>;

// On-demand revalidation (BE-8.1 → FE-8.1): the API tells Next.js which pages changed.

/** Header carrying `REVALIDATE_SECRET` on `POST {WEB_INTERNAL_URL}/api/revalidate`. */
export const REVALIDATE_SECRET_HEADER = 'x-revalidate-secret';

export const revalidateRequestSchema = z.object({
  paths: z
    .array(z.string().regex(/^\/[a-z0-9/._-]*$/))
    .min(1)
    .max(20),
});
export type RevalidateRequest = z.infer<typeof revalidateRequestSchema>;
