import { COMMENT_MAX_LENGTH, type CommentRow } from '@asafa/shared';

/** Which comment a list edits: the class teacher's (FE-4.2) or the principal's (FE-4.3). */
export type CommentKind = 'classTeacher' | 'principal';

export type CommentState = {
  kind: CommentKind;
  order: string[];
  server: Record<string, CommentRow>;
  /** What was typed. Kept after saving, so trailing spaces typed mid-sentence survive a save. */
  drafts: Record<string, string>;
  stale: Record<string, true>;
  locked: boolean;
};

export type CommentAction =
  | { type: 'edit'; id: string; text: string }
  | { type: 'restore'; drafts: Record<string, string> }
  | { type: 'saveSucceeded'; rows: CommentRow[] }
  | { type: 'reloaded'; rows: CommentRow[]; staleIds: string[] }
  | { type: 'locked' };

export function savedComment(row: CommentRow, kind: CommentKind): string {
  return (kind === 'classTeacher' ? row.classTeacherComment : row.principalComment) ?? '';
}

/** The comment's concurrency token (`...CommentAt` from the GET, BE-4.3). */
export function commentBase(row: CommentRow, kind: CommentKind): string | null {
  return kind === 'classTeacher' ? row.classTeacherCommentAt : row.principalCommentAt;
}

export function initCommentState(
  rows: CommentRow[],
  kind: CommentKind,
  locked: boolean,
): CommentState {
  return {
    kind,
    order: rows.map((row) => row.enrollmentId),
    server: Object.fromEntries(rows.map((row) => [row.enrollmentId, row])),
    drafts: {},
    stale: {},
    locked,
  };
}

export function commentReducer(state: CommentState, action: CommentAction): CommentState {
  switch (action.type) {
    case 'edit': {
      if (state.locked || !state.server[action.id]) return state;
      const stale = { ...state.stale };
      delete stale[action.id];
      return { ...state, drafts: { ...state.drafts, [action.id]: action.text }, stale };
    }
    case 'restore':
      return { ...state, drafts: { ...state.drafts, ...action.drafts } };
    case 'saveSucceeded': {
      const server = { ...state.server };
      const stale = { ...state.stale };
      for (const row of action.rows) {
        server[row.enrollmentId] = row;
        delete stale[row.enrollmentId];
      }
      return { ...state, server, stale };
    }
    case 'reloaded': {
      const server = { ...state.server };
      const staleIds = new Set(action.staleIds);
      for (const row of action.rows) {
        const before = server[row.enrollmentId];
        if (
          before &&
          commentBase(before, state.kind) !== commentBase(row, state.kind) &&
          isDirty(state, row.enrollmentId)
        ) {
          staleIds.add(row.enrollmentId);
        }
        server[row.enrollmentId] = row;
      }
      const drafts = { ...state.drafts };
      const stale = { ...state.stale };
      for (const id of staleIds) {
        delete drafts[id];
        stale[id] = true;
      }
      return {
        ...state,
        order: action.rows.map((row) => row.enrollmentId),
        server,
        drafts,
        stale,
      };
    }
    case 'locked':
      return { ...state, locked: true };
  }
}

export function commentText(state: CommentState, id: string): string {
  const draft = state.drafts[id];
  const row = state.server[id];
  return draft ?? (row ? savedComment(row, state.kind) : '');
}

export function isDirty(state: CommentState, id: string): boolean {
  const draft = state.drafts[id];
  const row = state.server[id];
  if (draft === undefined || !row) return false;
  return draft.trim() !== savedComment(row, state.kind);
}

export function isTooLong(text: string): boolean {
  return text.trim().length > COMMENT_MAX_LENGTH;
}

export function unsavedCommentIds(state: CommentState): string[] {
  return state.order.filter((id) => isDirty(state, id));
}

export type CommentSaveRow = {
  enrollmentId: string;
  classTeacherComment?: string | null;
  principalComment?: string | null;
  updatedAt: string | null;
};

/** Changed comments within the limit, trimmed; an emptied box clears the comment (null). */
export function commentsToSave(state: CommentState): CommentSaveRow[] {
  return unsavedCommentIds(state).flatMap((id) => {
    const text = (state.drafts[id] ?? '').trim();
    if (text.length > COMMENT_MAX_LENGTH) return [];
    const row = state.server[id]!;
    const value = text === '' ? null : text;
    return [
      state.kind === 'classTeacher'
        ? {
            enrollmentId: id,
            classTeacherComment: value,
            updatedAt: commentBase(row, 'classTeacher'),
          }
        : { enrollmentId: id, principalComment: value, updatedAt: commentBase(row, 'principal') },
    ];
  });
}

/** Inserts a suggested comment at the cursor, with a space on either side where needed. */
export function insertAt(
  text: string,
  insert: string,
  start: number,
  end: number,
): {
  text: string;
  cursor: number;
} {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === '' || /\s$/.test(before) ? '' : ' ';
  const trail = after === '' || /^\s/.test(after) ? '' : ' ';
  const piece = `${lead}${insert}${trail}`;
  return { text: `${before}${piece}${after}`, cursor: before.length + piece.length };
}
