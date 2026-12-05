import { classArm, suggestNextClass, type ClassForSuggestion } from './promotion.js';

const cls = (id: string, sortOrder: number, isActive = true): ClassForSuggestion => ({
  id,
  name: id,
  sortOrder,
  isActive,
});

describe('classArm', () => {
  it('reads the arm letter after the class number', () => {
    expect(classArm('JSS1 A')).toBe('A');
    expect(classArm('JSS1b')).toBe('B');
    expect(classArm('SS3')).toBeNull();
    expect(classArm('Primary 4')).toBeNull();
  });
});

describe('suggestNextClass', () => {
  const school = [
    cls('Primary 6', 60),
    cls('JSS1', 70),
    cls('JSS2', 80),
    cls('JSS3', 90),
    cls('SS1', 100),
    cls('SS2', 110),
    cls('SS3', 120),
  ];

  it('suggests the class with the next sort order', () => {
    expect(suggestNextClass(school[1]!, school)).toEqual({
      outcome: 'PROMOTED',
      nextClassId: 'JSS2',
    });
    expect(suggestNextClass(school[0]!, school)).toEqual({
      outcome: 'PROMOTED',
      nextClassId: 'JSS1',
    });
    expect(suggestNextClass(school[3]!, school)).toEqual({
      outcome: 'PROMOTED',
      nextClassId: 'SS1',
    });
  });

  it('suggests GRADUATED for the last class', () => {
    expect(suggestNextClass(school[6]!, school)).toEqual({
      outcome: 'GRADUATED',
      nextClassId: null,
    });
  });

  it('skips deactivated classes', () => {
    const withGap = [cls('JSS1', 70), cls('JSS2', 80, false), cls('JSS3', 90)];
    expect(suggestNextClass(withGap[0]!, withGap).nextClassId).toBe('JSS3');
  });

  it('prefers the same arm when arms share a sort order', () => {
    const arms = [cls('JSS1 A', 70), cls('JSS1 B', 70), cls('JSS2 A', 80), cls('JSS2 B', 80)];
    expect(suggestNextClass(arms[1]!, arms).nextClassId).toBe('JSS2 B');
    expect(suggestNextClass(arms[0]!, arms).nextClassId).toBe('JSS2 A');
  });

  it('ignores other arms of the same class when arms have their own sort order', () => {
    const arms = [cls('JSS1 A', 71), cls('JSS1 B', 72), cls('JSS2 A', 81), cls('JSS2 B', 82)];
    expect(suggestNextClass(arms[0]!, arms).nextClassId).toBe('JSS2 A');
    expect(suggestNextClass(arms[1]!, arms).nextClassId).toBe('JSS2 A');
  });

  it('falls back to the first by name when no arm matches', () => {
    const arms = [cls('SS3', 120), cls('JSS3', 90), cls('SS1 B', 100), cls('SS1 A', 100)];
    expect(suggestNextClass(arms[1]!, arms).nextClassId).toBe('SS1 A');
  });
});
