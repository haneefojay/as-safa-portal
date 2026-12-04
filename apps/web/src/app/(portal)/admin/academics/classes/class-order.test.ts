import type { SchoolClass } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { groupByLevel, moveWithinGroup, nextSortOrder } from './class-order';

const make = (name: string, level: SchoolClass['level'], sortOrder: number): SchoolClass => ({
  id: name,
  name,
  level,
  sortOrder,
  isActive: true,
});

const classes = [
  make('SS1', 'SSS', 120),
  make('Nursery 1', 'EARLY_YEARS', 10),
  make('Primary 2', 'PRIMARY', 40),
  make('Primary 1', 'PRIMARY', 30),
  make('JSS1 B', 'JSS', 90),
  make('JSS1 A', 'JSS', 90),
];

describe('groupByLevel', () => {
  it('groups in level order and sorts each group, names breaking ties', () => {
    expect(groupByLevel(classes).map((g) => [g.label, g.classes.map((c) => c.name)])).toEqual([
      ['Early Years', ['Nursery 1']],
      ['Primary', ['Primary 1', 'Primary 2']],
      ['Junior Secondary', ['JSS1 A', 'JSS1 B']],
      ['Senior Secondary', ['SS1']],
    ]);
  });
});

describe('moveWithinGroup', () => {
  const primary = groupByLevel(classes)[1]!.classes;
  const jss = groupByLevel(classes)[2]!.classes;

  it('swaps orders with the neighbour', () => {
    expect(moveWithinGroup(primary, 1, -1)).toEqual([
      { id: 'Primary 2', sortOrder: 30 },
      { id: 'Primary 1', sortOrder: 40 },
    ]);
  });

  it('does nothing at either end', () => {
    expect(moveWithinGroup(primary, 0, -1)).toEqual([]);
    expect(moveWithinGroup(primary, 1, 1)).toEqual([]);
  });

  it('separates two classes with the same order', () => {
    expect(moveWithinGroup(jss, 0, 1)).toEqual([{ id: 'JSS1 A', sortOrder: 91 }]);
    expect(moveWithinGroup(jss, 1, -1)).toEqual([{ id: 'JSS1 B', sortOrder: 89 }]);
  });
});

describe('nextSortOrder', () => {
  it('goes after the last class of the level or of earlier levels', () => {
    expect(nextSortOrder(classes, 'PRIMARY')).toBe(41);
    expect(nextSortOrder([make('Nursery 1', 'EARLY_YEARS', 10)], 'JSS')).toBe(11);
    expect(nextSortOrder([], 'SSS')).toBe(1);
  });
});
