import { describe, expect, it } from 'vitest';
import { editWindowUntil } from './edit-window';

// 4 Dec 2026, 10:00 in Lagos.
const now = new Date('2026-12-04T09:00:00Z');

describe('editWindowUntil', () => {
  it('ends the chosen day at 23:59 Lagos time', () => {
    expect(editWindowUntil('2026-12-04', now)).toEqual({ until: '2026-12-04T23:59:00+01:00' });
    expect(editWindowUntil('2026-12-10', now)).toEqual({ until: '2026-12-10T23:59:00+01:00' });
  });

  it('refuses past days and days beyond the 7-day limit', () => {
    expect(editWindowUntil('2026-12-03', now)).toEqual({ error: 'Choose today or a later day.' });
    expect(editWindowUntil('2026-12-11', now)).toEqual({
      error: 'Choose a day in the next 7 days.',
    });
    expect(editWindowUntil(null, now)).toEqual({ error: 'Enter a date as DD/MM/YYYY.' });
  });
});
