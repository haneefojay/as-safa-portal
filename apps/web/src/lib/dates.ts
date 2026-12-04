import { SCHOOL_TIME_ZONE, isIsoDate } from '@asafa/shared';
import { tz } from '@date-fns/tz';
import { format, parseISO } from 'date-fns';

/**
 * Display rules (AGENTS.md, design system): dates `2 Dec 2026`, with time `2 Dec 2026, 10:42`,
 * always in Africa/Lagos. Date inputs show DD/MM/YYYY; values are `YYYY-MM-DD` (ADR-0004).
 */
const lagos = tz(SCHOOL_TIME_ZONE);

/** ISO timestamp (UTC) → `2 Dec 2026, 10:42` in Lagos time. */
export function formatDateTime(isoTimestamp: string): string {
  return format(parseISO(isoTimestamp), 'd MMM yyyy, HH:mm', { in: lagos });
}

/** ISO timestamp (UTC) → `10:42` in Lagos time (e.g. "Saved 10:42"). */
export function formatTime(isoTimestamp: string): string {
  return format(parseISO(isoTimestamp), 'HH:mm', { in: lagos });
}

/** ISO timestamp (UTC) → `2 Dec 2026`, the day in Lagos time. */
export function formatTimestampDate(isoTimestamp: string): string {
  return format(parseISO(isoTimestamp), 'd MMM yyyy', { in: lagos });
}

/** `YYYY-MM-DD` → `2 Dec 2026`. Date-only values have no time zone. */
export function formatDate(isoDate: string): string {
  const date = isoDateToLocal(isoDate);
  return date ? format(date, 'd MMM yyyy') : isoDate;
}

/** `YYYY-MM-DD` → `DD/MM/YYYY` for date inputs. */
export function isoDateToDisplay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

const DISPLAY_DATE = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/;
const COMPACT_DATE = /^(\d{2})(\d{2})(\d{4})$/;

/**
 * `2/12/2026`, `02/12/2026`, `02-12-2026`, `02.12.2026`, `02 12 2026` or `02122026` →
 * `2026-12-02`; null if not a real date.
 */
export function displayDateToIso(input: string): string | null {
  const trimmed = input.trim().replace(/\s+/g, ' ');
  const match = DISPLAY_DATE.exec(trimmed) ?? COMPACT_DATE.exec(trimmed);
  if (!match) return null;
  const [, d, m, y] = match as unknown as [string, string, string, string];
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

/** `YYYY-MM-DD` → a local Date at midnight (for the calendar grid). */
export function isoDateToLocal(isoDate: string): Date | null {
  if (!isIsoDate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** Local Date (from the calendar grid) → `YYYY-MM-DD`. */
export function localToIsoDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/**
 * A whole-day range in Lagos time (UTC+1 all year, no daylight saving) for APIs that take ISO
 * timestamps with an exclusive end: `2026-12-02`..`2026-12-03` covers both days in full.
 */
export function lagosDayRange(
  fromIsoDate: string,
  toIsoDate: string,
): { from?: string; to?: string } {
  const range: { from?: string; to?: string } = {};
  if (fromIsoDate) range.from = `${fromIsoDate}T00:00:00+01:00`;
  if (toIsoDate) {
    const next = new Date(`${toIsoDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    range.to = `${next.toISOString().slice(0, 10)}T00:00:00+01:00`;
  }
  return range;
}
