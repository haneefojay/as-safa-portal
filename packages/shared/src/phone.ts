import { parsePhoneNumberFromString as parseWithMetadata } from 'libphonenumber-js/core';
import { NG_MOBILE_METADATA } from './ng-phone-metadata.js';

/** libphonenumber-js with Nigeria's mobile metadata only (see scripts/ng-phone-metadata.mjs). */
function parsePhoneNumberFromString(text: string, country: 'NG') {
  return parseWithMetadata(text, country, NG_MOBILE_METADATA);
}

/**
 * Nigerian mobile numbers only (ADR-0004). The `mobile` metadata treats landlines as
 * invalid, which is what we want: SMS needs a mobile number. Only Nigeria's metadata is loaded,
 * so the browser does not download every country's (FE-9.2).
 *
 * Accepts `08031234567`, `8031234567`, `2348031234567`, `+234 803 123 4567`,
 * `0803-123-4567` and returns E.164 (`+2348031234567`), or `null` if not a valid
 * Nigerian mobile number.
 */
export function normaliseNigerianPhone(input: string): string | null {
  let digits = input.trim().replace(/[\s\-().]/g, '');
  if (digits === '') return null;

  const hasPlus = digits.startsWith('+');
  if (hasPlus) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;

  let candidate: string;
  if (digits.startsWith('234')) {
    // Common slip: country code followed by the trunk 0 (+234 0803...).
    const national = digits.slice(3).replace(/^0/, '');
    candidate = `+234${national}`;
  } else if (hasPlus) {
    // Another country code.
    return null;
  } else if (digits.length === 10 && !digits.startsWith('0')) {
    candidate = `0${digits}`;
  } else {
    candidate = digits;
  }

  const parsed = parsePhoneNumberFromString(candidate, 'NG');
  if (!parsed || parsed.country !== 'NG' || !parsed.isValid()) return null;
  return parsed.number;
}

/** `+2348031234567` → `0803 123 4567`. Returns the input unchanged if it cannot be parsed. */
export function formatPhoneForDisplay(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164, 'NG');
  if (!parsed || parsed.country !== 'NG') return e164;
  const national = parsed.nationalNumber; // 8031234567
  if (national.length !== 10) return parsed.formatNational();
  return `0${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}

/** For logs and audit rows: `+2348031234567` → `+234803****567`. */
export function maskPhone(phone: string): string {
  if (phone.length < 10) return '****';
  return `${phone.slice(0, 7)}****${phone.slice(-3)}`;
}
