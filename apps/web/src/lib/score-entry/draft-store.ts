/**
 * Unsaved edits kept on this device (FE-4.1), so a dropped connection or a closed tab does not
 * lose work. Every call is wrapped in try/catch: private browsing, a full disk or a blocked
 * storage must never break score entry; the edits then live in memory only.
 */

const PREFIX = 'asafa:draft';

export type DraftKind = 'scores' | 'comments' | 'principal' | 'conduct';

/** One key per user, sheet and term, so a shared phone never mixes two teachers' drafts. */
export function draftKey(kind: DraftKind, userId: string, ...parts: string[]): string {
  return [PREFIX, kind, userId, ...parts].join(':');
}

/**
 * Each unsaved row with the server's `updatedAt` it was based on. A draft whose base no longer
 * matches the server is dropped on restore (someone saved a newer value elsewhere).
 */
export type StoredDraft<T> = Record<string, { base: string | null; value: T }>;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readDraft<T>(key: string): StoredDraft<T> {
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredDraft<T>) : {};
  } catch {
    return {};
  }
}

export function writeDraft<T>(key: string, draft: StoredDraft<T>): void {
  try {
    const store = storage();
    if (!store) return;
    if (Object.keys(draft).length === 0) store.removeItem(key);
    else store.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the edits are still in memory and autosave keeps trying.
  }
}
