import { describe, expect, it } from 'vitest';
import {
  displayDateToIso,
  formatDate,
  formatDateTime,
  lagosDayRange,
  isoDateToDisplay,
  localToIsoDate,
  isoDateToLocal,
} from './dates';

describe('dates', () => {
  it('formats timestamps in Lagos time', () => {
    // 09:42 UTC is 10:42 in Lagos (UTC+1, no daylight saving).
    expect(formatDateTime('2026-12-02T09:42:00.000Z')).toBe('2 Dec 2026, 10:42');
  });

  it('formats date-only values without shifting the day', () => {
    expect(formatDate('2026-12-02')).toBe('2 Dec 2026');
  });

  it('converts between DD/MM/YYYY and ISO dates', () => {
    expect(isoDateToDisplay('2026-12-02')).toBe('02/12/2026');
    expect(displayDateToIso('2/12/2026')).toBe('2026-12-02');
    expect(displayDateToIso('02-12-2026')).toBe('2026-12-02');
    expect(displayDateToIso(' 02 12  2026 ')).toBe('2026-12-02');
    expect(displayDateToIso('02122026')).toBe('2026-12-02');
    expect(displayDateToIso('2122026')).toBeNull();
    expect(displayDateToIso('30/02/2026')).toBeNull();
    expect(displayDateToIso('2026-12-02')).toBeNull();
  });

  it('round-trips calendar dates', () => {
    const local = isoDateToLocal('2014-03-09');
    expect(local).not.toBeNull();
    expect(localToIsoDate(local as Date)).toBe('2014-03-09');
  });
});

describe('lagosDayRange', () => {
  it('covers whole Lagos days with an exclusive end, across month and year ends', () => {
    expect(lagosDayRange('2026-12-02', '2026-12-31')).toEqual({
      from: '2026-12-02T00:00:00+01:00',
      to: '2027-01-01T00:00:00+01:00',
    });
    expect(lagosDayRange('', '2027-02-28')).toEqual({ to: '2027-03-01T00:00:00+01:00' });
    expect(lagosDayRange('', '')).toEqual({});
  });
});
