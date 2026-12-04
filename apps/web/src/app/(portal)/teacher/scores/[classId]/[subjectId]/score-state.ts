import {
  type ComponentScore,
  type GradeBand,
  SCORE_COMPONENTS,
  type ScoreComponent,
  type ScoreRow,
  type ScoreSheet,
  type ScoreSheetRow,
  type ScoreSheetSaveRow,
  computeTotal,
  gradeFor,
  isComplete,
  toScoreRow,
  toStoredScores,
} from '@asafa/shared';
import { cellText, normaliseTyped, parseScore } from '@/lib/score-entry/parse-score';

/** The text in each of a row's three cells, as typed. */
export type CellDraft = Record<ScoreComponent, string>;

/**
 * Score sheet editing state (FE-4.1). `server` is the last thing the API confirmed; `drafts`
 * hold what the teacher typed and has not been confirmed yet; `sending` is the request in flight.
 */
export type ScoreState = {
  order: string[];
  server: Record<string, ScoreSheetRow>;
  drafts: Record<string, CellDraft>;
  sending: Record<string, CellDraft>;
  /** Rows reloaded after someone else saved them ("Updated elsewhere, check this row"). */
  stale: Record<string, true>;
  locked: boolean;
};

export type ScoreAction =
  | { type: 'edit'; id: string; component: ScoreComponent; text: string }
  | { type: 'restore'; drafts: Record<string, CellDraft> }
  | { type: 'saveStarted'; sent: Record<string, CellDraft> }
  | { type: 'saveSucceeded'; rows: ScoreSheetRow[] }
  | { type: 'saveFailed' }
  | { type: 'reloaded'; rows: ScoreSheetRow[]; staleIds: string[] }
  | { type: 'locked' };

export function initScoreState(sheet: ScoreSheet): ScoreState {
  return {
    order: sheet.rows.map((row) => row.enrollmentId),
    server: Object.fromEntries(sheet.rows.map((row) => [row.enrollmentId, row])),
    drafts: {},
    sending: {},
    stale: {},
    locked: !sheet.canEdit,
  };
}

/** The cells of a stored row as text. */
export function serverDraft(row: ScoreSheetRow): CellDraft {
  const scores = toScoreRow(row);
  return {
    test1: cellText(scores.test1),
    test2: cellText(scores.test2),
    exam: cellText(scores.exam),
  };
}

function sameDraft(a: CellDraft | undefined, b: CellDraft | undefined): boolean {
  if (!a || !b) return false;
  return SCORE_COMPONENTS.every((c) => a[c] === b[c]);
}

function without<T>(record: Record<string, T>, ids: Iterable<string>): Record<string, T> {
  const next = { ...record };
  for (const id of ids) delete next[id];
  return next;
}

export function scoreReducer(state: ScoreState, action: ScoreAction): ScoreState {
  switch (action.type) {
    case 'edit': {
      const row = state.server[action.id];
      if (!row || state.locked) return state;
      const current = state.drafts[action.id] ?? serverDraft(row);
      const draft = { ...current, [action.component]: normaliseTyped(action.text) };
      return {
        ...state,
        drafts: { ...state.drafts, [action.id]: draft },
        stale: without(state.stale, [action.id]),
      };
    }
    case 'restore': {
      const drafts = { ...state.drafts };
      for (const [id, draft] of Object.entries(action.drafts)) {
        if (state.server[id]) drafts[id] = draft;
      }
      return { ...state, drafts };
    }
    case 'saveStarted':
      return { ...state, sending: action.sent };
    case 'saveSucceeded': {
      const server = { ...state.server };
      const drafts = { ...state.drafts };
      const stale = { ...state.stale };
      for (const row of action.rows) {
        const id = row.enrollmentId;
        server[id] = row;
        // Clear the draft only if nothing was typed while the request was in flight.
        if (sameDraft(drafts[id], state.sending[id])) delete drafts[id];
        delete stale[id];
      }
      return { ...state, server, drafts, stale, sending: {} };
    }
    case 'saveFailed':
      return { ...state, sending: {} };
    case 'reloaded': {
      const server = { ...state.server };
      const staleIds = new Set(action.staleIds);
      for (const row of action.rows) {
        const id = row.enrollmentId;
        const before = server[id];
        // A row someone else saved while this teacher had an unsent edit is stale too: sending
        // the edit with the new updatedAt would silently overwrite their value.
        if (before && before.updatedAt !== row.updatedAt && state.drafts[id]) staleIds.add(id);
        server[id] = row;
      }
      const stale = { ...state.stale };
      for (const id of staleIds) stale[id] = true;
      return {
        ...state,
        server,
        order: action.rows.map((row) => row.enrollmentId),
        drafts: without(state.drafts, staleIds),
        sending: {},
        stale,
      };
    }
    case 'locked':
      return { ...state, locked: true, sending: {} };
  }
}

export type RowStatus = 'empty' | 'partial' | 'complete';

export type RowView = {
  id: string;
  row: ScoreSheetRow;
  texts: CellDraft;
  /** Problem per cell, as a short hint ("max 20") and a full sentence. */
  errors: Partial<Record<ScoreComponent, { short: string; message: string }>>;
  /** Valid values (invalid cells count as not entered). */
  values: ScoreRow;
  total: number;
  complete: boolean;
  grade: string | null;
  remark: string | null;
  entered: number;
  status: RowStatus;
  dirty: boolean;
  invalid: boolean;
  stale: boolean;
};

export function rowView(state: ScoreState, id: string, bands: readonly GradeBand[]): RowView {
  const row = state.server[id]!;
  const texts = state.drafts[id] ?? serverDraft(row);
  const stored = toScoreRow(row);
  const values = { ...stored };
  const errors: RowView['errors'] = {};
  let dirty = false;
  for (const component of SCORE_COMPONENTS) {
    const parsed = parseScore(component, texts[component]);
    if (parsed.ok) {
      values[component] = parsed.value;
      if (parsed.value !== stored[component]) dirty = true;
    } else {
      values[component] = null;
      errors[component] = { short: parsed.short, message: parsed.message };
      dirty = true;
    }
  }
  const invalid = Object.keys(errors).length > 0;
  const complete = !invalid && isComplete(values);
  const total = computeTotal(values);
  const graded = complete ? gradeFor(total, bands) : null;
  const entered = SCORE_COMPONENTS.filter((c) => values[c] !== null).length;
  return {
    id,
    row,
    texts,
    errors,
    values,
    total,
    complete,
    grade: graded?.grade ?? null,
    remark: graded?.remark ?? null,
    entered,
    status: complete ? 'complete' : entered === 0 && !invalid ? 'empty' : 'partial',
    dirty,
    invalid,
    stale: state.stale[id] === true,
  };
}

/** Rows to send now: changed, valid and not already in flight. */
export function rowsToSave(state: ScoreState): {
  sent: Record<string, CellDraft>;
  rows: ScoreSheetSaveRow[];
} {
  const sent: Record<string, CellDraft> = {};
  const rows: ScoreSheetSaveRow[] = [];
  for (const id of state.order) {
    const draft = state.drafts[id];
    const server = state.server[id];
    if (!draft || !server) continue;
    const values: Partial<Record<ScoreComponent, ComponentScore>> = {};
    let valid = true;
    let changed = false;
    const stored = toScoreRow(server);
    for (const component of SCORE_COMPONENTS) {
      const parsed = parseScore(component, draft[component]);
      if (!parsed.ok) {
        valid = false;
        break;
      }
      values[component] = parsed.value;
      if (parsed.value !== stored[component]) changed = true;
    }
    if (!valid || !changed) continue;
    sent[id] = draft;
    rows.push({
      enrollmentId: id,
      ...toStoredScores(values as ScoreRow),
      updatedAt: server.updatedAt,
    });
  }
  return { sent, rows };
}

/** Rows with edits the server has not confirmed (valid or not). */
export function unsavedIds(state: ScoreState): string[] {
  return state.order.filter((id) => {
    const draft = state.drafts[id];
    const row = state.server[id];
    return draft !== undefined && row !== undefined && !sameDraftValues(draft, row);
  });
}

function sameDraftValues(draft: CellDraft, row: ScoreSheetRow): boolean {
  const stored = toScoreRow(row);
  return SCORE_COMPONENTS.every((component) => {
    const parsed = parseScore(component, draft[component]);
    return parsed.ok && parsed.value === stored[component];
  });
}
