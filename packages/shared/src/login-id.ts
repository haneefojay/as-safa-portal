import { normaliseNigerianPhone } from './phone.js';

/**
 * One normalised `loginId` per user (ADR-0006). Students log in with their Admission
 * Number, teachers with their phone number, Admins with a username.
 *
 * Trim; if the value is a valid Nigerian mobile number, return it in E.164;
 * otherwise uppercase it. Login runs the same function before lookup.
 */
export function normaliseLoginId(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '') return '';
  return normaliseNigerianPhone(trimmed) ?? trimmed.toUpperCase();
}
