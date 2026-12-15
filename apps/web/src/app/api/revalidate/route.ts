import { createHash, timingSafeEqual } from 'node:crypto';
import { REVALIDATE_SECRET_HEADER, revalidateRequestSchema } from '@asafa/shared';
import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { serverEnv } from '@/env';

/** Compares two secrets in constant time (hashing first makes the lengths equal). */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * On-demand revalidation (FE-8.1, BE-8.1 contract): the API calls this after news changes, with
 * the shared secret, and lists the pages to rebuild. In production Nginx sends public `/api/*`
 * to the API, so only the API reaches this route, over `WEB_INTERNAL_URL`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const secret = request.headers.get(REVALIDATE_SECRET_HEADER);
  if (!secret || !sameSecret(secret, serverEnv().REVALIDATE_SECRET)) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send JSON: { "paths": ["/news"] }' }, { status: 400 });
  }
  const parsed = revalidateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Send { "paths": ["/news"] }' }, { status: 400 });
  }

  for (const path of parsed.data.paths) revalidatePath(path);
  return NextResponse.json({ revalidated: parsed.data.paths });
}
