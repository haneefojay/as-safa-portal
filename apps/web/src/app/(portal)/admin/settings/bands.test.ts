import { DEFAULT_GRADE_BANDS } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { describeSegments } from './band-bar';
import { type BandDraft, bandSegments, checkBands, sameBands, toDrafts } from './bands';

function drafts(rows: [string, string, string, string][]): BandDraft[] {
  return rows.map(([grade, minScore, maxScore, remark], i) => ({
    key: `k${i}`,
    grade,
    minScore,
    maxScore,
    remark,
  }));
}

describe('bandSegments', () => {
  it('draws the default scale as six bands with no gaps or overlaps', () => {
    const segments = bandSegments(toDrafts(DEFAULT_GRADE_BANDS));
    expect(segments.map((s) => s.kind)).toEqual(['band', 'band', 'band', 'band', 'band', 'band']);
    expect(segments[0]).toMatchObject({ from: 0, to: 39, grade: 'F' });
    expect(segments.at(-1)).toMatchObject({ from: 70, to: 100, grade: 'A' });
    expect(describeSegments(segments)).toBe('The grades cover 0 to 100 with no gaps or overlaps.');
  });

  it('shows a gap and an overlap where they are', () => {
    const segments = bandSegments(
      drafts([
        ['A', '70', '100', 'Excellent'],
        ['B', '55', '72', 'Good'],
        ['F', '0', '49', 'Fail'],
      ]),
    );
    expect(segments).toEqual([
      { kind: 'band', from: 0, to: 49, grade: 'F', index: 2 },
      { kind: 'gap', from: 50, to: 54 },
      { kind: 'band', from: 55, to: 69, grade: 'B', index: 1 },
      { kind: 'overlap', from: 70, to: 72 },
      { kind: 'band', from: 73, to: 100, grade: 'A', index: 0 },
    ]);
    expect(describeSegments(segments)).toBe('Not covered: 50–54. Covered twice: 70–72.');
  });

  it('treats a row whose scores do not parse as not covering anything', () => {
    const segments = bandSegments(drafts([['A', '0', 'x', 'All']]));
    expect(segments).toEqual([{ kind: 'gap', from: 0, to: 100 }]);
  });
});

describe('checkBands', () => {
  it('returns the bands highest first when they are valid', () => {
    const check = checkBands(
      drafts([
        ['F', '0', '49', 'Fail'],
        ['P', '50', '100', 'Pass'],
      ]),
    );
    expect(check.rows).toEqual({});
    expect(check.overall).toEqual([]);
    expect(check.bands?.map((b) => b.grade)).toEqual(['P', 'F']);
  });

  it('reports row problems before checking coverage', () => {
    const check = checkBands(
      drafts([
        ['', '0', '49', 'Fail'],
        ['P', '50', '101', 'Pass'],
        ['Q', '50', '100', ''],
      ]),
    );
    expect(check.rows).toEqual({
      0: 'Enter a grade, such as A.',
      1: 'Scores are whole numbers from 0 to 100.',
      2: 'Enter a remark, such as Excellent.',
    });
    expect(check.bands).toBeNull();
  });

  it('uses the shared rules for gaps, overlaps and repeated grades', () => {
    const check = checkBands(
      drafts([
        ['A', '60', '100', 'Excellent'],
        ['A', '0', '40', 'Fail'],
      ]),
    );
    expect(check.rows[1]).toBe('Grade A is used twice.');
    const gap = checkBands(
      drafts([
        ['A', '60', '100', 'Excellent'],
        ['F', '0', '40', 'Fail'],
      ]),
    );
    expect(gap.overall).toEqual(['No grade covers 41–59.']);
    expect(gap.bands).toBeNull();
  });
});

describe('sameBands', () => {
  it('ignores surrounding spaces but notices any real change', () => {
    const rows = toDrafts(DEFAULT_GRADE_BANDS);
    expect(sameBands(rows, DEFAULT_GRADE_BANDS)).toBe(true);
    rows[0]!.remark = ' Excellent ';
    expect(sameBands(rows, DEFAULT_GRADE_BANDS)).toBe(true);
    rows[0]!.minScore = '75';
    expect(sameBands(rows, DEFAULT_GRADE_BANDS)).toBe(false);
  });
});
