import {
  ABSENT,
  MAX_TOTAL,
  SCORE_LIMITS,
  type ScoreRow,
  componentState,
  computeTotal,
  isComplete,
  isValidComponentValue,
  toScoreRow,
  toStoredScores,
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

describe('componentState', () => {
  it('is scored when a number is stored, even 0', () => {
    expect(componentState(0, false)).toBe('scored');
    expect(componentState(20, false)).toBe('scored');
  });
  it('is absent when only the flag is set', () => {
    expect(componentState(null, true)).toBe('absent');
  });
  it('is empty when nothing is entered', () => {
    expect(componentState(null, false)).toBe('empty');
  });
});

describe('toScoreRow / toStoredScores', () => {
  const stored = {
    test1: 15,
    test2: null,
    exam: null,
    test1Absent: false,
    test2Absent: true,
    examAbsent: false,
  };

  it('maps absent flags to ABS and empty to null', () => {
    expect(toScoreRow(stored)).toEqual({ test1: 15, test2: ABSENT, exam: null });
  });

  it('round-trips', () => {
    expect(toStoredScores(toScoreRow(stored))).toEqual(stored);
  });

  it('feeds computeTotal and isComplete', () => {
    const row = toScoreRow({ ...stored, exam: 40 });
    expect(computeTotal(row)).toBe(55);
    expect(isComplete(row)).toBe(true);
  });

  it('counts all ABS as complete with a total of 0', () => {
    const row = toScoreRow({
      test1: null,
      test2: null,
      exam: null,
      test1Absent: true,
      test2Absent: true,
      examAbsent: true,
    });
    expect(computeTotal(row)).toBe(0);
    expect(isComplete(row)).toBe(true);
  });
});
