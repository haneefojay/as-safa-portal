import { describe, expect, it } from 'vitest';
import { publicationSmsLine, smsCountsLine } from './sms';

describe('publicationSmsLine', () => {
  it('lists the non-zero counts, worst news last', () => {
    expect(
      publicationSmsLine({
        pending: 2,
        sent: 40,
        delivered: 0,
        failed: 1,
        undeliverable: 0,
        skipped: 1,
      }),
    ).toBe('40 sent, 2 waiting, 1 failed, 1 skipped (no valid phone)');
  });

  it('is null when the version texted nobody', () => {
    expect(
      publicationSmsLine({
        pending: 0,
        sent: 0,
        delivered: 0,
        failed: 0,
        undeliverable: 0,
        skipped: 0,
      }),
    ).toBeNull();
  });
});

describe('smsCountsLine', () => {
  it('reads PENDING and QUEUED together as waiting', () => {
    expect(
      smsCountsLine({
        pending: 1,
        queued: 3,
        sent: 80,
        delivered: 2,
        failed: 1,
        undeliverable: 0,
        total: 87,
      }),
    ).toBe('2 delivered, 80 sent, 4 waiting, 1 failed');
  });
});
