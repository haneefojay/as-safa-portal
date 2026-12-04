import { maskPhone } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { formatMaskedPhone } from './phone-display';

describe('formatMaskedPhone', () => {
  it('shows a masked E.164 number in the local grouping', () => {
    expect(formatMaskedPhone(maskPhone('+2348031234567'))).toBe('0803 *** *567');
  });

  it('leaves anything else alone', () => {
    expect(formatMaskedPhone('****')).toBe('****');
  });
});
