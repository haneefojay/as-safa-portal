'use client';

import type {
  SaveScoreSheetResponse,
  ScoreComponent,
  ScoreSheet,
  ScoreSheetRow,
} from '@asafa/shared';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { useAuth } from '@/components/providers/auth-provider';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import type { RunResult } from '@/lib/score-entry/autosave';
import { type StoredDraft, draftKey, readDraft, writeDraft } from '@/lib/score-entry/draft-store';
import { SaveIndicator } from '@/lib/score-entry/save-indicator';
import { staleIndexes } from '@/lib/score-entry/stale-rows';
import { useAutosave } from '@/lib/score-entry/use-autosave';
import { useMediaQuery } from '@/lib/use-media-query';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { ScoreCards } from './score-cards';
import { ScoreGrid } from './score-grid';
import {
  type CellDraft,
  type ScoreAction,
  type ScoreState,
  initScoreState,
  rowView,
  rowsToSave,
  scoreReducer,
  serverDraft,
  unsavedIds,
} from './score-state';

export type ScoreEntryProps = {
  sheet: ScoreSheet;
  /** Injected in tests; defaults to the API. */
  api?: {
    save: (body: unknown) => Promise<SaveScoreSheetResponse>;
    reload: () => Promise<ScoreSheet>;
  };
};

/** Why the sheet is read-only, in the teacher's words. */
export function lockMessage(reason: ScoreSheet['lockedReason'], termName: string) {
  if (reason === 'TERM_NOT_ACTIVE') {
    return {
      title: `${termName} is closed, so scores are read only.`,
      body: 'If a score needs correcting, ask an Admin to open the term for corrections.',
    };
  }
  return {
    title: 'These results are published, so scores are read only.',
    body: 'If a score needs correcting, ask an Admin to unpublish the class results first.',
  };
}

/**
 * FE-4.1 score entry. Holds the sheet's state outside React's render cycle (a ref plus a mirror
 * in state), so an autosave that runs straight after another always sees the latest rows.
 */
export function ScoreEntry({ sheet, api }: ScoreEntryProps) {
  const me = useAuth();
  const wide = useMediaQuery('(min-width: 768px)', true);
  const query = { classId: sheet.classId, subjectId: sheet.subjectId, termId: sheet.term.id };

  const io = React.useMemo(
    () =>
      api ?? {
        save: (body: unknown) => apiClient.put<SaveScoreSheetResponse>('/score-sheets', body),
        reload: () => apiClient.get<ScoreSheet>('/score-sheets', { query }),
      },
    // The query is fixed for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api],
  );

  const [state, setState] = React.useState(() => initScoreState(sheet));
  const stateRef = React.useRef<ScoreState>(state);
  const dispatch = React.useCallback((action: ScoreAction) => {
    stateRef.current = scoreReducer(stateRef.current, action);
    setState(stateRef.current);
  }, []);
  const [lockedReason, setLockedReason] = React.useState(sheet.lockedReason);

  const run = async (): Promise<RunResult> => {
    const { sent, rows } = rowsToSave(stateRef.current);
    if (rows.length === 0) return 'nothing';
    dispatch({ type: 'saveStarted', sent });
    try {
      const response = await io.save({ ...query, rows });
      dispatch({ type: 'saveSucceeded', rows: response.rows });
      return 'saved';
    } catch (error) {
      dispatch({ type: 'saveFailed' });
      if (isApiError(error) && error.code === 'STALE_ROW') {
        const staleIds = staleIndexes(error).flatMap((i) => rows[i]?.enrollmentId ?? []);
        const fresh = await io.reload();
        dispatch({ type: 'reloaded', rows: fresh.rows, staleIds });
        return 'again';
      }
      if (isApiError(error) && error.status === 423) {
        const reason = error.details[0]?.message;
        setLockedReason(reason === 'TERM_NOT_ACTIVE' ? 'TERM_NOT_ACTIVE' : 'PUBLISHED');
        dispatch({ type: 'locked' });
        return 'locked';
      }
      throw error;
    }
  };
  const { controller, status } = useAutosave(run);

  // Unsaved edits are mirrored to this device (FE-4.1), keyed by user, class, subject and term.
  const storageKey = draftKey('scores', me.user.id, sheet.classId, sheet.subjectId, sheet.term.id);
  const unsaved = unsavedIds(state);

  React.useEffect(() => {
    const stored = readDraft<CellDraft>(storageKey);
    const restore: Record<string, CellDraft> = {};
    for (const [id, entry] of Object.entries(stored)) {
      const row = stateRef.current.server[id];
      if (row && row.updatedAt === entry.base) restore[id] = entry.value;
    }
    const count = Object.keys(restore).length;
    if (count === 0 || stateRef.current.locked) return;
    dispatch({ type: 'restore', drafts: restore });
    toast.info(
      count === 1
        ? 'Restored 1 unsaved row from this device. Saving it now.'
        : `Restored ${count} unsaved rows from this device. Saving them now.`,
    );
    controller.touch();
  }, [storageKey, controller, dispatch]);

  React.useEffect(() => {
    // Locked: keep any stored draft (it is restored if the results are unpublished unchanged).
    if (state.locked) return;
    const draft: StoredDraft<CellDraft> = {};
    for (const id of unsaved) {
      const row = state.server[id] as ScoreSheetRow;
      draft[id] = { base: row.updatedAt, value: state.drafts[id] ?? serverDraft(row) };
    }
    writeDraft(storageKey, draft);
    // `unsaved` is derived from `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, storageKey]);

  const { dialog } = useUnsavedChanges(unsaved.length > 0, 'some scores');

  const views = state.order.map((id) => rowView(state, id, sheet.bands));
  const invalidCount = views.filter((v) => v.invalid).length;
  const completeCount = views.filter((v) => v.complete).length;

  // "Show incomplete only" keeps the rows it showed when switched on, so a row does not vanish
  // while the teacher is still typing in it.
  const [incompleteOnly, setIncompleteOnly] = React.useState<Set<string> | null>(null);
  const shown = incompleteOnly ? views.filter((v) => incompleteOnly.has(v.id)) : views;

  const onEdit = (id: string, component: ScoreComponent, text: string) => {
    dispatch({ type: 'edit', id, component, text });
    controller.touch();
  };
  const flush = () => controller.flush();

  const lock = state.locked ? lockMessage(lockedReason, sheet.term.name) : null;

  return (
    <div className="grid gap-4">
      {lock ? (
        <Notice tone="info" title={lock.title}>
          {lock.body}
        </Notice>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid gap-1">
          <p className="text-body font-semibold text-ink-900 tabular-nums">
            {completeCount} of {views.length} complete
          </p>
          {!state.locked || status.kind === 'locked' ? (
            <SaveIndicator
              status={status}
              unsaved={unsaved.length}
              invalid={invalidCount}
              onRetry={flush}
            />
          ) : null}
        </div>
        <label className="flex items-center gap-3 text-body text-ink-900">
          <Switch
            checked={incompleteOnly !== null}
            onCheckedChange={(on) =>
              setIncompleteOnly(
                on ? new Set(views.filter((v) => !v.complete).map((v) => v.id)) : null,
              )
            }
          />
          Show incomplete only
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong/50 bg-paper px-4 py-8 text-center text-body text-ink-600">
          {incompleteOnly
            ? 'Every student’s scores are complete.'
            : 'No students offer this subject.'}
        </p>
      ) : wide ? (
        <ScoreGrid views={shown} readOnly={state.locked} onEdit={onEdit} onRowBlur={flush} />
      ) : (
        <ScoreCards views={shown} readOnly={state.locked} onEdit={onEdit} onLeaveStudent={flush} />
      )}
      {dialog}
    </div>
  );
}
