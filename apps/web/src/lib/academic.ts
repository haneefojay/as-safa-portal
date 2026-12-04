import type { AcademicContext } from '@asafa/shared';

/** `First Term, 2026/2027`; the session alone if no term is active; null if neither is set. */
export function termLabel({ activeSession, activeTerm }: AcademicContext): string | null {
  if (!activeSession) return null;
  return activeTerm ? `${activeTerm.name}, ${activeSession.name}` : activeSession.name;
}
