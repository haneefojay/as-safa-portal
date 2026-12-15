import mobileMetadata from 'libphonenumber-js/mobile/metadata';
import { NG_MOBILE_METADATA } from './ng-phone-metadata.js';
import { formatPhoneForDisplay, maskPhone, normaliseNigerianPhone } from './phone.js';

describe('normaliseNigerianPhone', () => {
  it.each([
    ['08031234567'],
    ['8031234567'],
    ['2348031234567'],
    ['+2348031234567'],
    ['+234 803 123 4567'],
    ['0803-123-4567'],
    ['0803 123 4567'],
    ['(0803) 123-4567'],
    ['  08031234567  '],
    ['+234 0803 123 4567'],
  ])('normalises %p to E.164', (input) => {
    expect(normaliseNigerianPhone(input)).toBe('+2348031234567');
  });

  it.each([
    ['07061234567', '+2347061234567'],
    ['09012345678', '+2349012345678'],
    ['08101234567', '+2348101234567'],
  ])('accepts other mobile prefixes: %p', (input, expected) => {
    expect(normaliseNigerianPhone(input)).toBe(expected);
  });

  it.each([
    ['', 'empty string'],
    ['   ', 'whitespace'],
    ['012345678', 'Lagos landline'],
    ['+23412345678', 'Lagos landline in international form'],
    ['+447911123456', 'UK mobile'],
    ['+12025550123', 'US number'],
    ['447911123456', 'UK mobile without plus'],
    ['0803123456', 'too short'],
    ['080312345678', 'too long'],
    ['0803ABC4567', 'letters'],
    ['ASA/2020/001', 'admission number'],
  ])('rejects %p (%s)', (input) => {
    expect(normaliseNigerianPhone(input)).toBeNull();
  });
});

describe('formatPhoneForDisplay', () => {
  it('formats E.164 as a local number', () => {
    expect(formatPhoneForDisplay('+2348031234567')).toBe('0803 123 4567');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatPhoneForDisplay('not a phone')).toBe('not a phone');
  });

  it('returns foreign numbers unchanged', () => {
    expect(formatPhoneForDisplay('+447911123456')).toBe('+447911123456');
  });
});

describe('maskPhone', () => {
  it('keeps the prefix and last three digits', () => {
    expect(maskPhone('+2348031234567')).toBe('+234803****567');
  });

  it('fully masks short values', () => {
    expect(maskPhone('12345')).toBe('****');
  });
});

describe('NG_MOBILE_METADATA', () => {
  it('matches the installed libphonenumber-js (else run scripts/ng-phone-metadata.mjs)', () => {
    expect(NG_MOBILE_METADATA).toEqual({
      version: mobileMetadata.version,
      country_calling_codes: { 234: mobileMetadata.country_calling_codes['234'] },
      countries: { NG: mobileMetadata.countries.NG },
    });
  });
});
