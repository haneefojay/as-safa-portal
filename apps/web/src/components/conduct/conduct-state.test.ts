import { describe, expect, it } from 'vitest';
import {
  conductReducer,
  conductToSave,
  fieldProblem,
  fieldText,
  initConductState,
  isRowComplete,
  unsavedConductIds,
} from './conduct-state';
import { ids, jss2Conduct } from './fixtures';

const init = () => initConductState(jss2Conduct().rows, false);

describe('conduct state', () => {
  it('checks traits from 1 to 10 and days present up to the days opened', () => {
    expect(fieldProblem('honesty', '', 62)).toBeNull();
    expect(fieldProblem('honesty', '10', 62)).toBeNull();
    expect(fieldProblem('honesty', '0', 62)).toBe('Honesty must be from 1 to 10.');
    expect(fieldProblem('honesty', '11', 62)).toBe('Honesty must be from 1 to 10.');
    expect(fieldProblem('daysPresent', '0', 62)).toBeNull();
    expect(fieldProblem('daysPresent', '63', 62)).toBe('Days present must be from 0 to 62.');
    expect(fieldProblem('daysPresent', '200', null)).toBeNull();
  });

  it('saves changed rows only, with nulls for empty boxes and the row token', () => {
    let state = init();
    state = conductReducer(state, {
      type: 'edit',
      id: ids.aisha,
      field: 'daysPresent',
      value: '58',
    });
    state = conductReducer(state, { type: 'edit', id: ids.tunde, field: 'leadership', value: '6' });
    expect(unsavedConductIds(state)).toEqual([ids.aisha]);
    expect(conductToSave(state, 62)).toEqual([
      {
        enrollmentId: ids.aisha,
        daysPresent: 58,
        punctuality: null,
        neatness: null,
        honesty: null,
        cooperation: null,
        attentiveness: null,
        leadership: null,
        updatedAt: null,
      },
    ]);
  });

  it('holds back a row with a bad value until it is fixed', () => {
    let state = init();
    state = conductReducer(state, { type: 'edit', id: ids.tunde, field: 'honesty', value: '12' });
    expect(unsavedConductIds(state)).toEqual([ids.tunde]);
    expect(conductToSave(state, 62)).toEqual([]);
    state = conductReducer(state, { type: 'edit', id: ids.tunde, field: 'honesty', value: '10' });
    expect(conductToSave(state, 62)).toEqual([
      expect.objectContaining({ honesty: 10, updatedAt: '2026-12-04T09:00:00.000Z' }),
    ]);
  });

  it('is complete only with days present and all six traits', () => {
    const state = init();
    expect(isRowComplete(state, ids.tunde)).toBe(true);
    expect(isRowComplete(state, ids.aisha)).toBe(false);
  });

  it('drops a draft for a row changed elsewhere and marks it', () => {
    let state = init();
    state = conductReducer(state, { type: 'edit', id: ids.tunde, field: 'neatness', value: '9' });
    const fresh = jss2Conduct().rows.map((r) =>
      r.enrollmentId === ids.tunde
        ? { ...r, neatness: 5, conductAt: '2026-12-05T09:00:00.000Z' }
        : r,
    );
    state = conductReducer(state, { type: 'reloaded', rows: fresh, staleIds: [] });
    expect(fieldText(state, ids.tunde, 'neatness')).toBe('5');
    expect(state.stale[ids.tunde]).toBe(true);
  });

  it('ignores edits once locked', () => {
    let state = conductReducer(init(), { type: 'locked' });
    state = conductReducer(state, { type: 'edit', id: ids.aisha, field: 'honesty', value: '8' });
    expect(unsavedConductIds(state)).toEqual([]);
  });
});
