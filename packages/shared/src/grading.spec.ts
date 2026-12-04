import { DEFAULT_GRADE_BANDS, type GradeBand, gradeFor, validateBands } from './grading.js';

describe('gradeFor with the default bands (Q8)', () => {
  const cases: [number, string, string][] = [
    [0, 'F', 'Fail'],
    [39, 'F', 'Fail'],
    [40, 'E', 'Pass'],
    [44, 'E', 'Pass'],
    [45, 'D', 'Fair'],
    [49, 'D', 'Fair'],
    [50, 'C', 'Good'],
    [59, 'C', 'Good'],
    [60, 'B', 'Very Good'],
    [69, 'B', 'Very Good'],
    [70, 'A', 'Excellent'],
    [100, 'A', 'Excellent'],
  ];

  it.each(cases)('%i → %s (%s)', (total, grade, remark) => {
    expect(gradeFor(total, DEFAULT_GRADE_BANDS)).toEqual({ grade, remark });
  });

  it('returns null when no band covers the total', () => {
    expect(gradeFor(50, [])).toBeNull();
    expect(gradeFor(101, DEFAULT_GRADE_BANDS)).toBeNull();
  });
});

describe('validateBands', () => {
  const band = (minScore: number, maxScore: number, grade: string): GradeBand => ({
    minScore,
    maxScore,
    grade,
    remark: grade,
  });

  it('accepts the defaults', () => {
    expect(validateBands(DEFAULT_GRADE_BANDS)).toEqual([]);
  });

  it('accepts a single band covering 0–100 and any order', () => {
    expect(validateBands([band(0, 100, 'P')])).toEqual([]);
    expect(validateBands([band(0, 49, 'F'), band(50, 100, 'P')])).toEqual([]);
  });

  it('rejects an empty list', () => {
    expect(validateBands([])).toEqual([{ index: null, message: 'Add at least one grade band.' }]);
  });

  it('finds a gap in the middle', () => {
    expect(validateBands([band(0, 39, 'F'), band(41, 100, 'P')])).toEqual([
      { index: null, message: 'No grade covers 40.' },
    ]);
    expect(validateBands([band(0, 39, 'F'), band(45, 100, 'P')])).toEqual([
      { index: null, message: 'No grade covers 40–44.' },
    ]);
  });

  it('finds a gap at the bottom and the top', () => {
    expect(validateBands([band(1, 100, 'A')])).toEqual([
      { index: null, message: 'No grade covers 0.' },
    ]);
    expect(validateBands([band(0, 98, 'A')])).toEqual([
      { index: null, message: 'No grade covers 99–100.' },
    ]);
    expect(validateBands([band(0, 99, 'A')])).toEqual([
      { index: null, message: 'No grade covers 100.' },
    ]);
  });

  it('finds overlaps', () => {
    expect(validateBands([band(0, 40, 'F'), band(40, 100, 'P')])).toEqual([
      { index: 1, message: 'Grade P overlaps another band.' },
    ]);
  });

  it('rejects out-of-range, inverted and fractional bands', () => {
    expect(validateBands([band(-1, 100, 'A')])[0]?.message).toMatch(/between 0 and 100/);
    expect(validateBands([band(0, 101, 'A')])[0]?.message).toMatch(/between 0 and 100/);
    expect(validateBands([band(50, 40, 'A')])[0]).toEqual({
      index: 0,
      message: 'The lowest score is above the highest score.',
    });
    expect(validateBands([band(0, 49.5, 'A')])[0]?.message).toMatch(/whole numbers/);
  });

  it('rejects a grade letter used twice (case-insensitive)', () => {
    expect(validateBands([band(0, 49, 'a'), band(50, 100, 'A')])).toEqual([
      { index: 1, message: 'Grade A is used twice.' },
    ]);
  });
});
