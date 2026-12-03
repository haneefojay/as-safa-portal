import {
  ABSENT,
  MAX_TOTAL,
  SCORE_LIMITS,
  type ScoreRow,
  computeTotal,
  isComplete,
  isValidComponentValue,
} from './scoring.js';

describe('scoring limits', () => {
  it('is Test 1 /20, Test 2 /20, Exam /60', () => {
    expect(SCORE_LIMITS).toEqual({ test1: 20, test2: 20, exam: 60 });
    expect(MAX_TOTAL).toBe(100);
  });
});

describe('isValidComponentValue', () => {
  it('accepts whole numbers within the limit', () => {
    expect(isValidComponentValue('test1', 0)).toBe(true);
    expect(isValidComponentValue('test1', 20)).toBe(true);
    expect(isValidComponentValue('exam', 60)).toBe(true);
  });

  it('rejects values above the limit, negatives and fractions', () => {
    expect(isValidComponentValue('test2', 21)).toBe(false);
    expect(isValidComponentValue('exam', 61)).toBe(false);
    expect(isValidComponentValue('test1', -1)).toBe(false);
    expect(isValidComponentValue('test1', 12.5)).toBe(false);
    expect(isValidComponentValue('test1', Number.NaN)).toBe(false);
  });
});

describe('computeTotal', () => {
  it('adds the three components', () => {
    expect(computeTotal({ test1: 15, test2: 18, exam: 52 })).toBe(85);
  });

  it('counts ABS as 0', () => {
    expect(computeTotal({ test1: ABSENT, test2: 18, exam: 52 })).toBe(70);
  });

  it('counts not-entered components as 0', () => {
    expect(computeTotal({ test1: 10, test2: null, exam: null })).toBe(10);
  });

  it('is 0 when nothing is entered', () => {
    expect(computeTotal({ test1: null, test2: null, exam: null })).toBe(0);
  });
});

describe('isComplete', () => {
  const cases: [ScoreRow, boolean][] = [
    [{ test1: 15, test2: 18, exam: 52 }, true],
    [{ test1: 0, test2: 0, exam: 0 }, true],
    [{ test1: ABSENT, test2: ABSENT, exam: ABSENT }, true],
    [{ test1: 15, test2: ABSENT, exam: 40 }, true],
    [{ test1: 15, test2: 18, exam: null }, false],
    [{ test1: null, test2: null, exam: null }, false],
  ];

  it.each(cases)('%p → %p', (row, expected) => {
    expect(isComplete(row)).toBe(expected);
  });
});
