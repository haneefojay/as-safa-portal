import { ageOn, isIsoDate, todayInLagos } from './dates.js';

describe('dates', () => {
  it('validates real calendar dates', () => {
    expect(isIsoDate('2014-05-01')).toBe(true);
    expect(isIsoDate('2016-02-29')).toBe(true);
    expect(isIsoDate('2015-02-29')).toBe(false);
    expect(isIsoDate('2014-13-01')).toBe(false);
    expect(isIsoDate('01/05/2014')).toBe(false);
  });

  it('computes age in whole years', () => {
    expect(ageOn('2014-05-01', '2026-04-30')).toBe(11);
    expect(ageOn('2014-05-01', '2026-05-01')).toBe(12);
    expect(ageOn('2014-05-01', '2026-12-03')).toBe(12);
  });

  it('uses the Lagos date (UTC+1)', () => {
    expect(todayInLagos(new Date('2026-12-03T23:30:00Z'))).toBe('2026-12-04');
    expect(todayInLagos(new Date('2026-12-03T22:30:00Z'))).toBe('2026-12-03');
  });
});
