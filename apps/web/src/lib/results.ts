import { ordinal } from '@asafa/shared';

/** Averages always show two decimal places (ADR-0010: 2 dp, half-up, rounded by the API). */
export function formatAverage(average: number): string {
  return average.toFixed(2);
}

/** `1st`, `2nd`, `23rd`; a dash when the student is not ranked (incomplete). */
export function formatPosition(position: number | null, outOf?: number): string {
  if (position === null) return '—';
  return outOf ? `${ordinal(position)} of ${outOf}` : ordinal(position);
}
