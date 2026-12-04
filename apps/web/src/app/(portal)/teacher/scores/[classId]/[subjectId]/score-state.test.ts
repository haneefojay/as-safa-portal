import { describe, expect, it } from 'vitest';
import { basicScienceSheet, ids, savedRow } from './fixtures';
import { initScoreState, rowView, rowsToSave, scoreReducer, unsavedIds } from './score-state';

const sheet = basicScienceSheet();
const bands = sheet.bands;

describe('score state', () => {
  it('shows server values, status, total and grade', () => {
    const state = initScoreState(sheet);
    expect(rowView(state, ids.aisha, bands)).toMatchObject({
      status: 'empty',
      total: 0,
      grade: null,
    });
    expect(rowView(state, ids.tunde, bands)).toMatchObject({
      status: 'partial',
      entered: 1,
      total: 15,
    });
    expect(rowView(state, ids.ngozi, bands)).toMatchObject({
      status: 'complete',
      total: 68,
      grade: 'B',
      texts: { test1: '18', test2: 'ABS', exam: '50' },
    });
  });

  it('updates total and grade live and highlights out-of-range cells with the limit', () => {
    let state = initScoreState(sheet);
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test1', text: '17' });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test2', text: 'a' });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'exam', text: '55' });
    expect(rowView(state, ids.aisha, bands)).toMatchObject({
      texts: { test1: '17', test2: 'ABS', exam: '55' },
      total: 72,
      grade: 'A',
      remark: 'Excellent',
      complete: true,
    });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'exam', text: '61' });
    const view = rowView(state, ids.aisha, bands);
    expect(view.invalid).toBe(true);
    expect(view.errors.exam?.short).toBe('max 60');
    expect(view.complete).toBe(false);
  });

  it('sends only changed, valid rows with their updatedAt and ABS as flags', () => {
    let state = initScoreState(sheet);
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test1', text: 'abs' });
    state = scoreReducer(state, { type: 'edit', id: ids.tunde, component: 'test1', text: '21' });
    // Typed back to the stored value: not a change.
    state = scoreReducer(state, { type: 'edit', id: ids.ngozi, component: 'exam', text: '50' });
    const { rows } = rowsToSave(state);
    expect(rows).toEqual([
      {
        enrollmentId: ids.aisha,
        test1: null,
        test2: null,
        exam: null,
        test1Absent: true,
        test2Absent: false,
        examAbsent: false,
        updatedAt: null,
      },
    ]);
    expect(unsavedIds(state)).toEqual([ids.aisha, ids.tunde]);
  });

  it('keeps an edit typed while its save was in flight', () => {
    let state = initScoreState(sheet);
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test1', text: '10' });
    const { sent } = rowsToSave(state);
    state = scoreReducer(state, { type: 'saveStarted', sent });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test2', text: '12' });
    state = scoreReducer(state, {
      type: 'saveSucceeded',
      rows: [savedRow(sheet.rows[0]!, { test1: 10, total: 10 })],
    });
    expect(rowView(state, ids.aisha, bands).texts).toEqual({ test1: '10', test2: '12', exam: '' });
    expect(rowsToSave(state).rows).toHaveLength(1);
    expect(rowsToSave(state).rows[0]?.updatedAt).toBe('2026-12-04T10:00:00.000Z');
  });

  it('replaces stale rows with the server value and marks them', () => {
    let state = initScoreState(sheet);
    state = scoreReducer(state, { type: 'edit', id: ids.tunde, component: 'test2', text: '9' });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test1', text: '11' });
    const fresh = basicScienceSheet().rows.map((r) =>
      r.enrollmentId === ids.tunde ? savedRow(r, { test2: 14, total: 29 }) : r,
    );
    state = scoreReducer(state, { type: 'reloaded', rows: fresh, staleIds: [ids.tunde] });
    expect(rowView(state, ids.tunde, bands)).toMatchObject({ stale: true, texts: { test2: '14' } });
    // Aisha's edit is still there and still goes out.
    expect(rowsToSave(state).rows.map((r) => r.enrollmentId)).toEqual([ids.aisha]);
  });

  it('ignores edits once locked', () => {
    let state = scoreReducer(initScoreState(sheet), { type: 'locked' });
    state = scoreReducer(state, { type: 'edit', id: ids.aisha, component: 'test1', text: '5' });
    expect(rowsToSave(state).rows).toHaveLength(0);
  });
});
