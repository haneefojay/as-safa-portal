import {
  AFFECTIVE_TRAITS,
  type AffectiveTrait,
  type ConductRow,
  MAX_DAYS_OPENED,
  TRAIT_MAX,
  TRAIT_MIN,
} from '@asafa/shared';

/** The editable columns, in sheet order: days present, then the six traits (template order). */
export type ConductField = 'daysPresent' | AffectiveTrait;
export const CONDUCT_FIELDS: readonly ConductField[] = [
  'daysPresent',
  ...AFFECTIVE_TRAITS.map((t) => t.key),
];

export const FIELD_LABEL: Record<ConductField, string> = {
  daysPresent: 'Days present',
  ...(Object.fromEntries(AFFECTIVE_TRAITS.map((t) => [t.key, t.label])) as Record<
    AffectiveTrait,
    string
  >),
};

/** What is typed in one row's boxes (strings, so a half-typed value is kept as typed). */
export type ConductDraft = Partial<Record<ConductField, string>>;

export type ConductState = {
  order: string[];
  server: Record<string, ConductRow>;
  drafts: Record<string, ConductDraft>;
  stale: Record<string, true>;
  locked: boolean;
};

export type ConductAction =
  | { type: 'edit'; id: string; field: ConductField; value: string }
  | { type: 'restore'; drafts: Record<string, ConductDraft> }
  | { type: 'saveSucceeded'; rows: ConductRow[] }
  | { type: 'reloaded'; rows: ConductRow[]; staleIds: string[] }
  | { type: 'locked' };

export function initConductState(rows: ConductRow[], locked: boolean): ConductState {
  return {
    order: rows.map((row) => row.enrollmentId),
    server: Object.fromEntries(rows.map((row) => [row.enrollmentId, row])),
    drafts: {},
    stale: {},
    locked,
  };
}

const saved = (row: ConductRow, field: ConductField): string => {
  const value = row[field];
  return value === null ? '' : String(value);
};

/** The value shown in a box: what was typed, else what is saved. */
export function fieldText(state: ConductState, id: string, field: ConductField): string {
  const draft = state.drafts[id]?.[field];
  const row = state.server[id];
  return draft ?? (row ? saved(row, field) : '');
}

export function isRowDirty(state: ConductState, id: string): boolean {
  const draft = state.drafts[id];
  const row = state.server[id];
  if (!draft || !row) return false;
  return CONDUCT_FIELDS.some((f) => draft[f] !== undefined && draft[f].trim() !== saved(row, f));
}

export function unsavedConductIds(state: ConductState): string[] {
  return state.order.filter((id) => isRowDirty(state, id));
}

/**
 * Why a typed value cannot be saved, or null. Empty is allowed (not entered yet). Days present
 * cannot exceed the days school opened, when the office has set it.
 */
export function fieldProblem(
  field: ConductField,
  text: string,
  daysOpened: number | null,
): string | null {
  const value = text.trim();
  if (value === '') return null;
  const n = Number(value);
  if (field === 'daysPresent') {
    const max = daysOpened ?? MAX_DAYS_OPENED;
    return /^\d+$/.test(value) && n <= max ? null : `Days present must be from 0 to ${max}.`;
  }
  return /^\d+$/.test(value) && n >= TRAIT_MIN && n <= TRAIT_MAX
    ? null
    : `${FIELD_LABEL[field]} must be from ${TRAIT_MIN} to ${TRAIT_MAX}.`;
}

export function rowProblems(state: ConductState, id: string, daysOpened: number | null): string[] {
  return CONDUCT_FIELDS.flatMap((field) => {
    const problem = fieldProblem(field, fieldText(state, id, field), daysOpened);
    return problem ? [problem] : [];
  });
}

/** Whether a row has days present and all six traits (what publishing needs). */
export function isRowComplete(state: ConductState, id: string): boolean {
  return CONDUCT_FIELDS.every((field) => fieldText(state, id, field).trim() !== '');
}

export type ConductSaveRow = { enrollmentId: string; updatedAt: string | null } & Record<
  ConductField,
  number | null
>;

/** Changed rows with every value valid; a row with a bad value waits until it is fixed. */
export function conductToSave(state: ConductState, daysOpened: number | null): ConductSaveRow[] {
  return unsavedConductIds(state).flatMap((id) => {
    if (rowProblems(state, id, daysOpened).length > 0) return [];
    const row = state.server[id]!;
    const values = Object.fromEntries(
      CONDUCT_FIELDS.map((field) => {
        const text = fieldText(state, id, field).trim();
        return [field, text === '' ? null : Number(text)];
      }),
    ) as Record<ConductField, number | null>;
    return [{ enrollmentId: id, ...values, updatedAt: row.conductAt }];
  });
}

export function conductReducer(state: ConductState, action: ConductAction): ConductState {
  switch (action.type) {
    case 'edit': {
      if (state.locked || !state.server[action.id]) return state;
      const stale = { ...state.stale };
      delete stale[action.id];
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.id]: { ...state.drafts[action.id], [action.field]: action.value },
        },
        stale,
      };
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
        if (before && before.conductAt !== row.conductAt && isRowDirty(state, row.enrollmentId)) {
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
      return { ...state, order: action.rows.map((row) => row.enrollmentId), server, drafts, stale };
    }
    case 'locked':
      return { ...state, locked: true };
  }
}
