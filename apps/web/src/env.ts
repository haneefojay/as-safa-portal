import 'server-only';
import { z } from 'zod';

/**
 * Server-side environment for the web app. Parsed once; a missing or invalid value stops the
 * server with a clear message instead of failing later on a request. Each variable is described
 * in `.env.example`.
 */
const serverEnvSchema = z.object({
  API_INTERNAL_URL: z.url(),
  NEXT_PUBLIC_APP_NAME: z.string().min(1),
  // Same rule as the API (apps/api/src/config/env.schema.ts).
  REVALIDATE_SECRET: z.string().min(32),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid web environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}
