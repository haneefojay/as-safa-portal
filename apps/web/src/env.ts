import 'server-only';
import { z } from 'zod';

/**
 * Server-side environment for the web app. Parsed once; a missing or invalid value stops the
 * server with a clear message instead of failing later on a request. Each variable is described
 * in `.env.example`.
 */

/**
 * What the public website needs (FE-8). Its pages are pre-rendered by `next build`, so these two
 * must also be set at build time; the secrets below are needed only when the server runs.
 */
const siteEnvSchema = z.object({
  API_INTERNAL_URL: z.url(),
  // The public origin of the web app (the API reads the same variable for CORS and cookies). The
  // website builds canonical URLs, Open Graph links and the sitemap from it.
  APP_ORIGIN: z.url(),
});

const serverEnvSchema = siteEnvSchema.extend({
  NEXT_PUBLIC_APP_NAME: z.string().min(1),
  // Same rule as the API (apps/api/src/config/env.schema.ts).
  REVALIDATE_SECRET: z.string().min(32),
});

export type SiteEnv = z.infer<typeof siteEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function parse<T extends z.ZodType>(schema: T): z.infer<T> {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid web environment: ${problems}`);
  }
  return parsed.data;
}

let cachedSite: SiteEnv | undefined;
let cached: ServerEnv | undefined;

/** The website's two values: safe to call while `next build` pre-renders pages. */
export function siteEnv(): SiteEnv {
  cachedSite ??= parse(siteEnvSchema);
  return cachedSite;
}

export function serverEnv(): ServerEnv {
  cached ??= parse(serverEnvSchema);
  return cached;
}
