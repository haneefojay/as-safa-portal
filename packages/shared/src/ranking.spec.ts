import { ordinal, rankCompetition, roundHalfUp, studentAverage } from './ranking.js';

describe('roundHalfUp', () => {
  it('rounds halves up at 2 dp, including binary edge cases', () => {
    expect(roundHalfUp(1.005)).toBe(1.01);
    expect(roundHalfUp(2.675)).toBe(2.68);
    expect(roundHalfUp(66.665)).toBe(66.67);
    expect(roundHalfUp(66.664)).toBe(66.66);
    expect(roundHalfUp(12.5, 0)).toBe(13);
  });
});

describe('studentAverage', () => {
  it('is the mean of totals to 2 dp', () => {
    expect(studentAverage([70, 80, 90])).toBe(80);
    expect(studentAverage([70, 71, 71])).toBe(70.67);
    expect(studentAverage([100, 99, 99])).toBe(99.33);
  });

  it('handles one subject, 0 and 100', () => {
    expect(studentAverage([55])).toBe(55);
    expect(studentAverage([0, 0])).toBe(0);
    expect(studentAverage([100, 100])).toBe(100);
  });

  it('is null with no subjects', () => {
    expect(studentAverage([])).toBeNull();
  });
});

describe('rankCompetition', () => {
  const rank = (values: (number | null)[]) =>
    rankCompetition(values, (v) => v).map((r) => r.position);

  it('gives 1, 2, 2, 4 for a tie', () => {
    expect(rank([90, 80, 80, 70])).toEqual([1, 2, 2, 4]);
  });

  it('keeps the input order and ranks highest first', () => {
    expect(rank([70, 90, 80])).toEqual([3, 1, 2]);
  });

  it('handles ties at the top and three-way ties', () => {
    expect(rank([90, 90, 80])).toEqual([1, 1, 3]);
    expect(rank([50, 50, 50, 40])).toEqual([1, 1, 1, 4]);
  });

  it('excludes incomplete students (null) without using up a place', () => {
    expect(rank([90, null, 80])).toEqual([1, null, 2]);
  });

  it('handles a single student, nobody ranked and an empty class', () => {
    expect(rank([42])).toEqual([1]);
    expect(rank([null, null])).toEqual([null, null]);
    expect(rank([])).toEqual([]);
  });

  it('ranks 0 (all ABS) as a real value', () => {
    expect(rank([0, 10])).toEqual([2, 1]);
  });

  it('returns the items', () => {
    const items = [{ id: 'a', avg: 50 }];
    expect(rankCompetition(items, (i) => i.avg)).toEqual([{ item: items[0], position: 1 }]);
  });
});

describe('ordinal', () => {
  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [22, '22nd'],
    [23, '23rd'],
    [101, '101st'],
    [111, '111th'],
  ])('%i → %s', (n, text) => {
    expect(ordinal(n)).toBe(text);
  });
});
