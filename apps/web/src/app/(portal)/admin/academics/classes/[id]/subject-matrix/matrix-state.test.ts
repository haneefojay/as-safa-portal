import { ApiError } from '@/lib/api-client';
import { describe, expect, it } from 'vitest';
import {
  buildPayload,
  canCopyPrevious,
  checkRow,
  copyPrevious,
  copyPreviousForAll,
  draftFrom,
  hasConflicts,
  matrixColumns,
  rowErrorsFrom,
  toggle,
} from './matrix-state';
import { ids, ss1Matrix } from './fixtures';

describe('subject matrix state', () => {
  const matrix = ss1Matrix();

  it('flags two subjects from one group before anything is saved', () => {
    const draft = toggle(matrix, draftFrom(matrix), ids.aisha, ids.fishery, true);
    expect(checkRow(matrix, draft, ids.aisha).conflicts).toEqual([
      'Choose only one of Agricultural Science, Fishery.',
    ]);
    expect(hasConflicts(matrix, draft)).toBe(true);
    const fixed = toggle(matrix, draft, ids.aisha, ids.agric, false);
    expect(hasConflicts(matrix, fixed)).toBe(false);
  });

  it('warns, without blocking, when a group has nothing chosen', () => {
    const draft = draftFrom(matrix);
    expect(checkRow(matrix, draft, ids.tunde)).toEqual({
      conflicts: [],
      warnings: ['No subject chosen from Agric/Fishery.'],
    });
    expect(hasConflicts(matrix, draft)).toBe(false);
  });

  it('sends only changed rows, subjects in the class order', () => {
    const unchanged = buildPayload(matrix, draftFrom(matrix));
    expect(unchanged).toEqual({ sessionId: ids.session, rows: [], force: false });

    let draft = toggle(matrix, draftFrom(matrix), ids.tunde, ids.chemistry, true);
    draft = toggle(matrix, draft, ids.tunde, ids.english, true);
    expect(buildPayload(matrix, draft, true)).toEqual({
      sessionId: ids.session,
      rows: [{ enrollmentId: ids.tunde, subjectIds: [ids.english, ids.chemistry] }],
      force: true,
    });

    // Ticking and unticking again is no change.
    const back = toggle(matrix, draft, ids.tunde, ids.chemistry, false);
    expect(buildPayload(matrix, toggle(matrix, back, ids.tunde, ids.english, false)).rows).toEqual(
      [],
    );
  });

  it('copies previous-session subjects for one row or every row that has them', () => {
    const tunde = matrix.rows[1]!;
    const draft = draftFrom(matrix);
    expect(canCopyPrevious(matrix, draft, tunde)).toBe(true);
    expect(canCopyPrevious(matrix, draft, matrix.rows[0]!)).toBe(false);
    const copied = copyPrevious(matrix, draft, tunde);
    expect(copied.get(ids.tunde)).toEqual([ids.english, ids.maths, ids.fishery]);
    expect(canCopyPrevious(matrix, copied, tunde)).toBe(false);
    const all = copyPreviousForAll(matrix, draft);
    expect(all.get(ids.tunde)).toEqual([ids.english, ids.maths, ids.fishery]);
    expect(all.get(ids.aisha)).toEqual([ids.english, ids.agric]);
  });

  it('maps API row errors back to students', () => {
    const draft = toggle(
      matrix,
      toggle(matrix, draftFrom(matrix), ids.aisha, ids.maths, true),
      ids.tunde,
      ids.english,
      true,
    );
    const payload = buildPayload(matrix, draft);
    const error = new ApiError({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: '1 row has problems.',
      details: [{ path: ['rows', 1, 'subjectIds'], message: 'Choose only one of A, B.' }],
    });
    expect([...rowErrorsFrom(error, payload)]).toEqual([[ids.tunde, 'Choose only one of A, B.']]);
    expect(rowErrorsFrom(new Error('offline'), payload).size).toBe(0);
  });

  it('puts a group’s subjects side by side under its name', () => {
    expect(
      matrixColumns(matrix).map((column) =>
        column.kind === 'group'
          ? `${column.group.name}: ${column.subjects.map((s) => s.name).join(' + ')}`
          : column.subject.name,
      ),
    ).toEqual([
      'English Language',
      'Mathematics',
      'Agric/Fishery: Agricultural Science + Fishery',
      'Chemistry',
    ]);
  });
});
