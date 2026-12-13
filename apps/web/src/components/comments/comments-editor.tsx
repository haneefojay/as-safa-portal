'use client';

import {
  COMMENT_MAX_LENGTH,
  type ClassComments,
  type CommentRow,
  type SaveCommentsResponse,
} from '@asafa/shared';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { useAuth } from '@/components/providers/auth-provider';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, isApiError } from '@/lib/api-client';
import { formatAverage } from '@/lib/results';
import { listName } from '@/lib/names';
import type { RunResult } from '@/lib/score-entry/autosave';
import { type StoredDraft, draftKey, readDraft, writeDraft } from '@/lib/score-entry/draft-store';
import { SaveIndicator } from '@/lib/score-entry/save-indicator';
import { staleIndexes } from '@/lib/score-entry/stale-rows';
import { useAutosave } from '@/lib/score-entry/use-autosave';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { cn } from '@/lib/utils';
import {
  type CommentAction,
  type CommentKind,
  type CommentState,
  commentBase,
  commentReducer,
  commentText,
  commentsToSave,
  initCommentState,
  insertAt,
  isTooLong,
  unsavedCommentIds,
} from './comment-state';

export type CommentsApi = {
  save: (rows: ReturnType<typeof commentsToSave>) => Promise<SaveCommentsResponse>;
  reload: () => Promise<ClassComments>;
};

/** The API for one class and term; `kind` picks the class teacher or principal endpoint. */
export function commentsApi(classId: string, termId: string, kind: CommentKind): CommentsApi {
  const base = `/classes/${classId}/terms/${termId}`;
  const path = kind === 'classTeacher' ? `${base}/comments` : `${base}/principal-comments`;
  return {
    save: (rows) => apiClient.put<SaveCommentsResponse>(path, { rows }),
    reload: () => apiClient.get<ClassComments>(`${base}/comments`),
  };
}

type CommentsEditorProps = {
  data: ClassComments;
  kind: CommentKind;
  /** Suggested comments (`GET /comment-bank`). */
  bank: string[];
  api?: CommentsApi;
};

/**
 * One comment box per student with what the writer needs beside it: the term average and how
 * many subjects are complete (class teacher), or the class teacher's comment (principal).
 * Autosaves like the score sheet (FE-4.2), and suggested comments insert at the cursor.
 */
export function CommentsEditor({ data, kind, bank, api }: CommentsEditorProps) {
  const me = useAuth();
  const io = React.useMemo(
    () => api ?? commentsApi(data.classId, data.term.id, kind),
    [api, data.classId, data.term.id, kind],
  );
  const canEdit = kind === 'classTeacher' ? data.canEdit : data.canEditPrincipal;

  const [state, setState] = React.useState(() => initCommentState(data.rows, kind, !canEdit));
  const stateRef = React.useRef<CommentState>(state);
  const dispatch = React.useCallback((action: CommentAction) => {
    stateRef.current = commentReducer(stateRef.current, action);
    setState(stateRef.current);
  }, []);

  const run = async (): Promise<RunResult> => {
    const rows = commentsToSave(stateRef.current);
    if (rows.length === 0) return 'nothing';
    try {
      const response = await io.save(rows);
      dispatch({ type: 'saveSucceeded', rows: response.rows });
      return 'saved';
    } catch (error) {
      if (isApiError(error) && error.code === 'STALE_ROW') {
        const staleIds = staleIndexes(error).flatMap((i) => rows[i]?.enrollmentId ?? []);
        const fresh = await io.reload();
        dispatch({ type: 'reloaded', rows: fresh.rows, staleIds });
        return 'again';
      }
      if (isApiError(error) && error.status === 423) {
        dispatch({ type: 'locked' });
        return 'locked';
      }
      throw error;
    }
  };
  const { controller, status } = useAutosave(run);

  const storageKey = draftKey(
    kind === 'classTeacher' ? 'comments' : 'principal',
    me.user.id,
    data.classId,
    data.term.id,
  );
  const unsaved = unsavedCommentIds(state);

  React.useEffect(() => {
    const restore: Record<string, string> = {};
    for (const [id, entry] of Object.entries(readDraft<string>(storageKey))) {
      const row = stateRef.current.server[id];
      if (row && commentBase(row, kind) === entry.base) restore[id] = entry.value;
    }
    const count = Object.keys(restore).length;
    if (count === 0 || stateRef.current.locked) return;
    dispatch({ type: 'restore', drafts: restore });
    toast.info(
      count === 1
        ? 'Restored 1 unsaved comment from this device. Saving it now.'
        : `Restored ${count} unsaved comments from this device. Saving them now.`,
    );
    controller.touch();
  }, [storageKey, kind, controller, dispatch]);

  React.useEffect(() => {
    if (state.locked) return;
    const draft: StoredDraft<string> = {};
    for (const id of unsaved) {
      const row = state.server[id] as CommentRow;
      draft[id] = { base: commentBase(row, kind), value: state.drafts[id] ?? '' };
    }
    writeDraft(storageKey, draft);
    // `unsaved` is derived from `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, storageKey, kind]);

  const { dialog } = useUnsavedChanges(unsaved.length > 0, 'some comments');

  const [active, setActive] = React.useState<string | null>(null);
  const boxes = React.useRef(new Map<string, HTMLTextAreaElement>());

  const edit = (id: string, text: string) => {
    dispatch({ type: 'edit', id, text });
    controller.touch();
  };

  const insert = (id: string, suggestion: string) => {
    const box = boxes.current.get(id);
    const text = commentText(stateRef.current, id);
    const start = box?.selectionStart ?? text.length;
    const end = box?.selectionEnd ?? text.length;
    const next = insertAt(text, suggestion, start, end);
    edit(id, next.text);
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const written = state.order.filter((id) => commentText(state, id).trim() !== '').length;
  const tooLong = state.order.filter((id) => isTooLong(commentText(state, id))).length;

  return (
    <div className="grid gap-4">
      {state.locked && kind === 'classTeacher' ? (
        <Notice
          title={
            data.lockedReason === 'TERM_NOT_ACTIVE'
              ? `${data.term.name} is closed, so comments are read only.`
              : 'These results are published, so comments are read only.'
          }
        >
          If a comment needs changing, ask an Admin
          {data.lockedReason === 'TERM_NOT_ACTIVE' ? '.' : ' to unpublish the class results first.'}
        </Notice>
      ) : null}

      <div className="grid gap-1">
        <p className="text-body font-semibold text-ink-900 tabular-nums">
          {written} of {state.order.length} have a comment
        </p>
        {!state.locked || status.kind === 'locked' ? (
          <SaveIndicator
            status={status}
            unsaved={unsaved.length}
            invalid={tooLong}
            onRetry={() => controller.flush()}
          />
        ) : null}
      </div>

      <ul className="grid gap-3">
        {state.order.map((id) => {
          const row = state.server[id]!;
          const text = commentText(state, id);
          const length = text.trim().length;
          const over = length > COMMENT_MAX_LENGTH;
          const name = listName(row);
          const countId = `${id}-count`;
          const showBank = active === id && !state.locked && bank.length > 0;
          return (
            <li key={id}>
              <Card
                className={cn(
                  'grid gap-3 p-4 sm:p-5',
                  state.stale[id] && 'border-warning-600/40 bg-warning-50',
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <div>
                    <p className="font-semibold text-ink-900">{name}</p>
                    <p className="text-small text-ink-600 tabular-nums">{row.admissionNumber}</p>
                  </div>
                  <p className="flex flex-wrap gap-x-4 text-small text-ink-600 tabular-nums">
                    <span>
                      Average {row.average === null ? 'not yet' : formatAverage(row.average)}
                    </span>
                    <span
                      className={cn(
                        row.subjects.complete < row.subjects.total &&
                          'font-semibold text-warning-600',
                      )}
                    >
                      {row.subjects.complete} of {row.subjects.total} subjects complete
                    </span>
                  </p>
                </div>

                {kind === 'principal' ? (
                  <p className="text-small text-ink-600">
                    <span className="font-semibold text-ink-900">Class teacher: </span>
                    {row.classTeacherComment ?? 'No comment yet.'}
                  </p>
                ) : null}

                <div className="grid gap-1.5">
                  <Textarea
                    ref={(node) => {
                      if (node) boxes.current.set(id, node);
                      else boxes.current.delete(id);
                    }}
                    rows={2}
                    aria-label={`${kind === 'classTeacher' ? 'Comment' : `${data.headTitle}’s remark`} for ${name}`}
                    aria-describedby={countId}
                    aria-invalid={over ? true : undefined}
                    readOnly={state.locked}
                    value={text}
                    placeholder={
                      state.locked ? 'No comment.' : 'Write a short comment for the report card'
                    }
                    onFocus={() => setActive(id)}
                    onChange={(event) => edit(id, event.target.value)}
                    onBlur={() => controller.flush()}
                    className="min-h-20"
                  />
                  <div className="flex flex-wrap justify-between gap-2 text-small">
                    {state.stale[id] ? (
                      <span className="font-semibold text-warning-600">
                        Updated elsewhere, check this comment
                      </span>
                    ) : (
                      <span />
                    )}
                    <span
                      id={countId}
                      className={cn(
                        'tabular-nums',
                        over ? 'font-semibold text-danger-600' : 'text-ink-600',
                      )}
                    >
                      {over
                        ? `${length - COMMENT_MAX_LENGTH} characters too long (${length} of ${COMMENT_MAX_LENGTH})`
                        : `${length} of ${COMMENT_MAX_LENGTH} characters`}
                    </span>
                  </div>
                </div>

                {showBank ? (
                  <div className="grid gap-1.5">
                    <p className="text-small font-semibold text-ink-600">Suggested comments</p>
                    <div className="flex flex-wrap gap-2">
                      {bank.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          // Keep the cursor in the box: insert where the teacher was typing.
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => insert(id, suggestion)}
                          className="min-h-11 rounded-full border border-line bg-paper px-3.5 py-2 text-left text-small text-ink-900 hover:border-brand-600/40 hover:bg-brand-50 pointer-fine:min-h-9"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
      {dialog}
    </div>
  );
}
