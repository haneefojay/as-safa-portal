import 'server-only';
import {
  type AcademicSession,
  MAX_PAGE_SIZE,
  type Paginated,
  type SessionSummary,
} from '@asafa/shared';
import { apiServer, getAcademicContext } from '@/lib/api-server';

export type PromotionSessions = {
  /** Newest first, as the API lists them. */
  sessions: SessionSummary[];
  /** `?sessionId=`, else the current session, else the newest; null when there is none. */
  session: SessionSummary | null;
};

/** The session a promotion page works on (FE-7), chosen in the URL so links keep it. */
export async function resolvePromotionSession(
  searchParams: Promise<{ sessionId?: string | string[] }>,
): Promise<PromotionSessions> {
  const [{ sessionId }, list, context] = await Promise.all([
    searchParams,
    apiServer<Paginated<AcademicSession>>(`/sessions?pageSize=${MAX_PAGE_SIZE}`),
    getAcademicContext(),
  ]);
  const sessions = list.items.map(({ terms: _terms, ...session }) => session);
  const wanted = typeof sessionId === 'string' && sessionId ? sessionId : context.activeSession?.id;
  const session = sessions.find((s) => s.id === wanted) ?? sessions[0] ?? null;
  return { sessions, session };
}

/** `?sessionId=` for links between promotion pages, so they stay on the same session. */
export function sessionQuery(sessionId: string): string {
  return `?sessionId=${encodeURIComponent(sessionId)}`;
}
