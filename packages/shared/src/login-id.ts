import { z } from 'zod';
import { normaliseNigerianPhone } from './phone.js';

/**
 * One normalised `loginId` per user (ADR-0006). Students log in with their Admission
 * Number, teachers with a Teacher ID set by an Admin, Admins with a username.
 *
 * Trim; if the value is a valid Nigerian mobile number, return it in E.164;
 * otherwise uppercase it. Login runs the same function before lookup. No identifier may
 * look like a phone number (the schemas below reject those), so the phone branch only
 * keeps old or mistyped input from matching anything by accident.
 */
export function normaliseLoginId(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '') return '';
  return normaliseNigerianPhone(trimmed) ?? trimmed.toUpperCase();
}

export function looksLikePhoneNumber(value: string): boolean {
  return normaliseNigerianPhone(value) !== null;
}

/** Admin username: 3–30 letters, digits, dot or underscore. Stored uppercased. */
export const adminUsernameSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters.')
  .max(30, 'Use at most 30 characters.')
  .regex(/^[A-Za-z0-9._]+$/, 'Use only letters, digits, dots and underscores.')
  .refine((value) => !looksLikePhoneNumber(value), 'Username cannot look like a phone number.')
  .transform(normaliseLoginId);

/** Teacher ID (ADR-0006, Q1): 2–20 letters, digits, `-` or `/`. Stored uppercased. */
export const teacherNumberSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(20, 'Use at most 20 characters.')
  .regex(/^[A-Za-z0-9/-]+$/, 'Use only letters, digits, "-" and "/".')
  .refine((value) => !looksLikePhoneNumber(value), 'Teacher ID cannot look like a phone number.')
  .transform(normaliseLoginId);

/** Admission Number (the student's Login ID). Stored uppercased. */
export const admissionNumberSchema = z
  .string()
  .trim()
  .min(1, 'Required.')
  .max(30, 'Use at most 30 characters.')
  .regex(/^[A-Za-z0-9/ .-]+$/, 'Use only letters, digits, spaces, ".", "-" and "/".')
  .refine(
    (value) => !looksLikePhoneNumber(value),
    'Admission Number cannot look like a phone number.',
  )
  .transform(normaliseLoginId);
