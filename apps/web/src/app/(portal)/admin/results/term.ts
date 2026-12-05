import 'server-only';
import { getAcademicContext } from '@/lib/api-server';

/** `?termId=` (a past term) or the active term; null when no term is active. */
export async function resolveTermId(
  searchParams: Promise<{ termId?: string | string[] }>,
): Promise<string | null> {
  const { termId } = await searchParams;
  if (typeof termId === 'string' && termId) return termId;
  return (await getAcademicContext()).activeTerm?.id ?? null;
}

/** Keeps a non-active term in links between results pages. */
export function termQuery(termId: string, activeTermId: string | null): string {
  return termId === activeTermId ? '' : `?termId=${encodeURIComponent(termId)}`;
}
