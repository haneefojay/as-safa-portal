/**
 * Averages and positions (ADR-0010, Q8). Position is by average within a class and term,
 * competition ranking (1, 2, 2, 4). Students with an incomplete subject are not ranked.
 */

/** Half-up rounding to `dp` decimal places, safe for values like 1.005. */
export function roundHalfUp(value: number, dp = 2): number {
  const factor = 10 ** dp;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Mean of subject totals, 2 dp half-up. `null` for no subjects. */
export function studentAverage(totals: readonly number[]): number | null {
  if (totals.length === 0) return null;
  const sum = totals.reduce((acc, total) => acc + total, 0);
  return roundHalfUp(sum / totals.length, 2);
}

/**
 * Competition ranking ("1224"), highest value first. Items whose key is `null` (incomplete)
 * get position `null` and do not take a place.
 */
export function rankCompetition<T>(
  items: readonly T[],
  key: (item: T) => number | null,
): { item: T; position: number | null }[] {
  const ranked = items
    .map((item, index) => ({ item, index, value: key(item) }))
    .filter((entry): entry is { item: T; index: number; value: number } => entry.value !== null)
    .sort((a, b) => b.value - a.value);

  const positions = new Map<number, number>();
  ranked.forEach((entry, i) => {
    const previous = ranked[i - 1];
    const position =
      previous && previous.value === entry.value ? (positions.get(previous.index) ?? i + 1) : i + 1;
    positions.set(entry.index, position);
  });

  return items.map((item, index) => ({ item, position: positions.get(index) ?? null }));
}

/** Ordinal for report cards: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
