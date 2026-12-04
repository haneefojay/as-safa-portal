import { CLASS_LEVELS, CLASS_LEVEL_LABELS, type ClassLevel, type SchoolClass } from '@asafa/shared';

export type LevelGroup = { level: ClassLevel; label: string; classes: SchoolClass[] };

const byOrder = (a: SchoolClass, b: SchoolClass) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en', { numeric: true });

/** Classes grouped Early Years → Senior Secondary, each in display order. Empty levels are left out. */
export function groupByLevel(classes: readonly SchoolClass[]): LevelGroup[] {
  return CLASS_LEVELS.map((level) => ({
    level,
    label: CLASS_LEVEL_LABELS[level],
    classes: classes.filter((item) => item.level === level).toSorted(byOrder),
  })).filter((group) => group.classes.length > 0);
}

export type OrderPatch = { id: string; sortOrder: number };

/**
 * Moving a class one place up or down within its group swaps its order with the neighbour's.
 * Two classes with the same order get distinct ones. Empty when there is no neighbour.
 */
export function moveWithinGroup(
  group: readonly SchoolClass[],
  index: number,
  direction: -1 | 1,
): OrderPatch[] {
  const current = group[index];
  const neighbour = group[index + direction];
  if (!current || !neighbour) return [];
  if (current.sortOrder === neighbour.sortOrder) {
    return [{ id: current.id, sortOrder: Math.max(0, neighbour.sortOrder + direction) }];
  }
  return [
    { id: current.id, sortOrder: neighbour.sortOrder },
    { id: neighbour.id, sortOrder: current.sortOrder },
  ];
}

/** A new class goes last in its level: after the level's last class, or after earlier levels'. */
export function nextSortOrder(classes: readonly SchoolClass[], level: ClassLevel): number {
  const rank = CLASS_LEVELS.indexOf(level);
  const before = classes.filter((item) => CLASS_LEVELS.indexOf(item.level) <= rank);
  const max = Math.max(0, ...before.map((item) => item.sortOrder));
  return max + 1;
}
