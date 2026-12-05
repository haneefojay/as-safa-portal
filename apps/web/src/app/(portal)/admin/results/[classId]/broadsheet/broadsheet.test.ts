import { describe, expect, it } from 'vitest';
import { failBand, isFailing, parseDetail, parseSort, sortRows } from './broadsheet';
import { DEFAULT_BANDS, ss1Broadsheet } from './fixtures';

const names = (rows: { surname: string }[]) => rows.map((r) => r.surname);

describe('sortRows', () => {
  const rows = ss1Broadsheet().students;

  it('sorts by position, ties by name, unranked students last', () => {
    // Bello and Adeyemi are both 2nd; Musa has an incomplete subject, so no position.
    expect(names(sortRows(rows, 'position'))).toEqual(['Okafor', 'Adeyemi', 'Bello', 'Musa']);
  });

  it('sorts by surname, then other names', () => {
    expect(names(sortRows(rows, 'name'))).toEqual(['Adeyemi', 'Bello', 'Musa', 'Okafor']);
  });

  it('does not change the array it was given', () => {
    const before = names(rows);
    sortRows(rows, 'name');
    expect(names(rows)).toEqual(before);
  });
});

describe('failBand', () => {
  it('is the lowest band (F 0–39 by default)', () => {
    expect(failBand(DEFAULT_BANDS)).toMatchObject({ grade: 'F', minScore: 0, maxScore: 39 });
  });

  it('follows the school’s own bands, in any order', () => {
    expect(
      failBand([
        { minScore: 0, maxScore: 49, grade: 'F9', remark: 'Fail' },
        { minScore: 50, maxScore: 100, grade: 'P', remark: 'Pass' },
      ]),
    ).toMatchObject({ grade: 'F9', maxScore: 49 });
  });

  it('is null when the level has no bands', () => {
    expect(failBand([])).toBeNull();
  });
});

describe('isFailing', () => {
  const band = failBand(DEFAULT_BANDS);
  const cell = (total: number | null) => ({ total, grade: null, components: null });

  it('is true for a complete total inside the fail band', () => {
    expect(isFailing(cell(39), band)).toBe(true);
    expect(isFailing(cell(0), band)).toBe(true);
  });

  it('is false at the pass mark, for incomplete, not offered, or without bands', () => {
    expect(isFailing(cell(40), band)).toBe(false);
    expect(isFailing(cell(null), band)).toBe(false);
    expect(isFailing(null, band)).toBe(false);
    expect(isFailing(cell(10), null)).toBe(false);
  });
});

describe('URL parameters', () => {
  it('defaults to totals and position', () => {
    expect(parseDetail(undefined)).toBe('totals');
    expect(parseDetail('components')).toBe('components');
    expect(parseDetail(['components'])).toBe('totals');
    expect(parseSort(undefined)).toBe('position');
    expect(parseSort('name')).toBe('name');
    expect(parseSort('surname')).toBe('position');
  });
});
