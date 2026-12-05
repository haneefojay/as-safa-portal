import type { Broadsheet, BroadsheetCell, BroadsheetDetail, GradeBandInput } from '@asafa/shared';

export type BroadsheetSort = 'position' | 'name';
export type BroadsheetRow = Broadsheet['students'][number];

/** `?detail=components` shows Test 1, Test 2 and Exam too; anything else is totals only. */
export function parseDetail(value: string | string[] | undefined): BroadsheetDetail {
  return value === 'components' ? 'components' : 'totals';
}

/** `?sort=name` sorts by surname; the default is position. */
export function parseSort(value: string | string[] | undefined): BroadsheetSort {
  return value === 'name' ? 'name' : 'position';
}

const byName = (a: BroadsheetRow, b: BroadsheetRow) =>
  a.surname.localeCompare(b.surname, 'en', { sensitivity: 'base' }) ||
  a.otherNames.localeCompare(b.otherNames, 'en', { sensitivity: 'base' });

/**
 * Rows by position (ties, then unranked students, by name) or by name. Unranked students (an
 * incomplete subject, so no position) always come after the ranked ones when sorting by position.
 */
export function sortRows(rows: BroadsheetRow[], sort: BroadsheetSort): BroadsheetRow[] {
  const copy = [...rows];
  if (sort === 'name') return copy.sort(byName);
  return copy.sort((a, b) => {
    if (a.position !== null && b.position !== null && a.position !== b.position) {
      return a.position - b.position;
    }
    if (a.position === null && b.position !== null) return 1;
    if (a.position !== null && b.position === null) return -1;
    return byName(a, b);
  });
}

/**
 * The fail band (working default, Haneef 5 Dec 2026): the class level's lowest grade band, the
 * one starting at 0 (by default F 0–39 Fail). Follows Settings → Grading, so changing the bands
 * changes what is highlighted. Null when the level has no bands.
 */
export function failBand(bands: GradeBandInput[]): GradeBandInput | null {
  return bands.reduce<GradeBandInput | null>(
    (lowest, band) => (lowest === null || band.minScore < lowest.minScore ? band : lowest),
    null,
  );
}

/** A complete subject total inside the fail band. Not offered or incomplete is never failing. */
export function isFailing(cell: BroadsheetCell | null, band: GradeBandInput | null): boolean {
  return band !== null && cell?.total != null && cell.total <= band.maxScore;
}
