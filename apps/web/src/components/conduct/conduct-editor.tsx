'use client';

import { type ClassConduct, type SaveConductResponse, TRAIT_MAX, TRAIT_MIN } from '@asafa/shared';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { useAuth } from '@/components/providers/auth-provider';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import { listName } from '@/lib/names';
import type { RunResult } from '@/lib/score-entry/autosave';
import { type StoredDraft, draftKey, readDraft, writeDraft } from '@/lib/score-entry/draft-store';
import { SaveIndicator } from '@/lib/score-entry/save-indicator';
import { staleIndexes } from '@/lib/score-entry/stale-rows';
import { useAutosave } from '@/lib/score-entry/use-autosave';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { cn } from '@/lib/utils';
import {
  CONDUCT_FIELDS,
  type ConductAction,
  type ConductDraft,
  type ConductField,
  type ConductState,
  FIELD_LABEL,
  conductReducer,
  conductToSave,
  fieldProblem,
  fieldText,
  initConductState,
  isRowComplete,
  rowProblems,
  unsavedConductIds,
} from './conduct-state';

export type ConductApi = {
  save: (rows: ReturnType<typeof conductToSave>) => Promise<SaveConductResponse>;
  reload: () => Promise<ClassConduct>;
};

export function conductApi(classId: string, termId: string): ConductApi {
  const path = `/classes/${classId}/terms/${termId}/conduct`;
  return {
    save: (rows) => apiClient.put<SaveConductResponse>(path, { rows }),
    reload: () => apiClient.get<ClassConduct>(path),
  };
}

/** Short visible labels (desktop headings and phone cards); each box's aria-label is in full. */
const SHORT: Record<ConductField, string> = {
  daysPresent: 'Present',
  punctuality: 'Punctual',
  neatness: 'Neatness',
  honesty: 'Honesty',
  cooperation: 'Co-op.',
  attentiveness: 'Attentive',
  leadership: 'Leader',
};

const GRID = 'sm:grid-cols-[minmax(9rem,1fr)_repeat(7,4.75rem)]';

/**
 * Attendance and the affective domain for a class (report card template, Dec 2026): days
 * present, then six traits from 1 to 10, per student. One set of boxes that reflows: a labelled
 * card per student on phones, one row per student from 640 px. Autosaves like the score sheet.
 */
export function ConductEditor({ data, api }: { data: ClassConduct; api?: ConductApi }) {
  const me = useAuth();
  const io = React.useMemo(
    () => api ?? conductApi(data.classId, data.term.id),
    [api, data.classId, data.term.id],
  );
  const { daysOpened } = data;

  const [state, setState] = React.useState(() => initConductState(data.rows, !data.canEdit));
  const stateRef = React.useRef<ConductState>(state);
  const dispatch = React.useCallback((action: ConductAction) => {
    stateRef.current = conductReducer(stateRef.current, action);
    setState(stateRef.current);
  }, []);

  const run = async (): Promise<RunResult> => {
    const rows = conductToSave(stateRef.current, daysOpened);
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

  const storageKey = draftKey('conduct', me.user.id, data.classId, data.term.id);
  const unsaved = unsavedConductIds(state);

  React.useEffect(() => {
    const restore: Record<string, ConductDraft> = {};
    for (const [id, entry] of Object.entries(readDraft<ConductDraft>(storageKey))) {
      const row = stateRef.current.server[id];
      if (row && row.conductAt === entry.base) restore[id] = entry.value;
    }
    const count = Object.keys(restore).length;
    if (count === 0 || stateRef.current.locked) return;
    dispatch({ type: 'restore', drafts: restore });
    toast.info(
      count === 1
        ? 'Restored 1 unsaved student from this device. Saving now.'
        : `Restored ${count} unsaved students from this device. Saving now.`,
    );
    controller.touch();
  }, [storageKey, controller, dispatch]);

  React.useEffect(() => {
    if (state.locked) return;
    const draft: StoredDraft<ConductDraft> = {};
    for (const id of unsaved) {
      draft[id] = { base: state.server[id]?.conductAt ?? null, value: state.drafts[id] ?? {} };
    }
    writeDraft(storageKey, draft);
    // `unsaved` is derived from `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, storageKey]);

  const { dialog } = useUnsavedChanges(unsaved.length > 0, 'some ratings');

  const edit = (id: string, field: ConductField, value: string) => {
    dispatch({ type: 'edit', id, field, value: value.replace(/\D/g, '').slice(0, 3) });
    controller.touch();
  };

  const complete = state.order.filter((id) => isRowComplete(state, id)).length;
  const invalid = state.order.filter((id) => rowProblems(state, id, daysOpened).length > 0).length;

  return (
    <div className="grid gap-4">
      {state.locked ? (
        <Notice
          title={
            data.lockedReason === 'TERM_NOT_ACTIVE'
              ? `${data.term.name} is closed, so these are read only.`
              : 'These results are published, so these are read only.'
          }
        >
          If something needs changing, ask an Admin
          {data.lockedReason === 'TERM_NOT_ACTIVE' ? '.' : ' to unpublish the class results first.'}
        </Notice>
      ) : null}
      {daysOpened === null && !state.locked ? (
        <Notice tone="warning" title="The school office has not set the days school opened.">
          You can enter everything now. Results cannot be published until the office sets it.
        </Notice>
      ) : null}

      <div className="grid gap-1">
        <p className="text-body font-semibold text-ink-900 tabular-nums">
          {complete} of {state.order.length} complete
        </p>
        <p className="text-small text-ink-600">
          Days present{daysOpened === null ? '' : ` (out of ${daysOpened})`}, then each trait from{' '}
          {TRAIT_MIN} to {TRAIT_MAX}.
        </p>
        {!state.locked || status.kind === 'locked' ? (
          <SaveIndicator
            status={status}
            unsaved={unsaved.length}
            invalid={invalid}
            onRetry={() => controller.flush()}
          />
        ) : null}
      </div>

      <Card className="overflow-hidden">
        <div
          aria-hidden="true"
          className={cn(
            'hidden gap-2 border-b border-line bg-subtle px-5 py-2 text-small font-semibold text-ink-600 sm:grid',
            GRID,
          )}
        >
          <span>Student</span>
          {CONDUCT_FIELDS.map((field) => (
            <span key={field} className="text-center" title={FIELD_LABEL[field]}>
              {SHORT[field]}
              {field === 'daysPresent' && daysOpened !== null ? (
                <span className="block font-normal tabular-nums">of {daysOpened}</span>
              ) : null}
            </span>
          ))}
        </div>
        <ul className="divide-y divide-line">
          {state.order.map((id) => {
            const row = state.server[id]!;
            const name = listName(row);
            const problems = rowProblems(state, id, daysOpened);
            const problemId = `${id}-problems`;
            return (
              <li
                key={id}
                className={cn(
                  'grid grid-cols-4 gap-x-2 gap-y-2 px-4 py-3 sm:items-center sm:px-5',
                  GRID,
                  state.stale[id] && 'bg-warning-50',
                )}
              >
                <div className="col-span-4 min-w-0 sm:col-span-1">
                  <p className="font-semibold text-ink-900">{name}</p>
                  <p className="text-small text-ink-600 tabular-nums">
                    {row.admissionNumber}
                    {state.stale[id] ? (
                      <span className="ml-2 font-semibold text-warning-600">
                        Updated elsewhere, check this student
                      </span>
                    ) : null}
                  </p>
                </div>
                {CONDUCT_FIELDS.map((field) => {
                  const text = fieldText(state, id, field);
                  const bad = fieldProblem(field, text, daysOpened) !== null;
                  const inputId = `${id}-${field}`;
                  const label =
                    field === 'daysPresent'
                      ? `Present${daysOpened === null ? '' : ` (of ${daysOpened} days)`} for ${name}`
                      : `${FIELD_LABEL[field]} for ${name}`;
                  return (
                    <div key={field} className="grid gap-0.5">
                      <label htmlFor={inputId} className="text-micro text-ink-600 sm:sr-only">
                        {SHORT[field]}
                      </label>
                      <Input
                        id={inputId}
                        aria-label={label}
                        inputMode="numeric"
                        autoComplete="off"
                        enterKeyHint="next"
                        readOnly={state.locked}
                        value={text}
                        aria-invalid={bad ? true : undefined}
                        aria-describedby={bad ? problemId : undefined}
                        onChange={(event) => edit(id, field, event.target.value)}
                        onBlur={() => controller.flush()}
                        className="h-11 px-2 text-center tabular-nums"
                      />
                    </div>
                  );
                })}
                {problems.length > 0 ? (
                  <p
                    id={problemId}
                    className="col-span-4 text-small font-semibold text-danger-600 sm:col-span-8"
                  >
                    {problems.join(' ')}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      {dialog}
    </div>
  );
}
