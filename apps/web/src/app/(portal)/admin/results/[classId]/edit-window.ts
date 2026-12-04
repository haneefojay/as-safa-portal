import { MAX_EDIT_WINDOW_DAYS } from '@asafa/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The end of a school day in Lagos (UTC+1 all year, no daylight saving). */
export function endOfLagosDay(isoDate: string): string {
  return `${isoDate}T23:59:00+01:00`;
}

/**
 * Checks a chosen last day for corrections against BE-4.5: in the future and at most 7 days
 * ahead. Returns the `until` timestamp, or the problem in words.
 */
export function editWindowUntil(
  isoDate: string | null,
  now: Date = new Date(),
): { until: string } | { error: string } {
  if (!isoDate) return { error: 'Enter a date as DD/MM/YYYY.' };
  const until = endOfLagosDay(isoDate);
  const time = new Date(until).getTime();
  if (time <= now.getTime()) return { error: 'Choose today or a later day.' };
  if (time - now.getTime() > MAX_EDIT_WINDOW_DAYS * DAY_MS) {
    return { error: `Choose a day in the next ${MAX_EDIT_WINDOW_DAYS} days.` };
  }
  return { until };
}
