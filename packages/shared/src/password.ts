import { COMMON_PASSWORDS } from './common-passwords.js';
import { normaliseLoginId } from './login-id.js';

/** Rules for passwords users choose (ADR-0005). The web form and the API both use these. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

/**
 * Generated (temporary) passwords: 6 characters with no look-alikes (no 0/O, 1/l/I), at least
 * one letter and one digit. Generation needs a CSPRNG, so it lives in the API.
 */
export const GENERATED_PASSWORD_LENGTH = 6;
export const GENERATED_PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export function isWellFormedGeneratedPassword(value: string): boolean {
  return (
    value.length === GENERATED_PASSWORD_LENGTH &&
    [...value].every((char) => GENERATED_PASSWORD_ALPHABET.includes(char)) &&
    /[A-Za-z]/.test(value) &&
    /\d/.test(value)
  );
}

export const PasswordProblem = {
  TOO_SHORT: 'TOO_SHORT',
  TOO_LONG: 'TOO_LONG',
  TOO_COMMON: 'TOO_COMMON',
  SAME_AS_LOGIN_ID: 'SAME_AS_LOGIN_ID',
  SAME_AS_CURRENT: 'SAME_AS_CURRENT',
} as const;

export type PasswordProblem = (typeof PasswordProblem)[keyof typeof PasswordProblem];

export const PASSWORD_PROBLEM_MESSAGES: Record<PasswordProblem, string> = {
  TOO_SHORT: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
  TOO_LONG: `Use at most ${PASSWORD_MAX_LENGTH} characters.`,
  TOO_COMMON: 'This password is too common. Choose another.',
  SAME_AS_LOGIN_ID: 'Your password cannot be your Login ID.',
  SAME_AS_CURRENT: 'Choose a password different from your current one.',
};

/** Problems that need no context: length and the common-password list. */
export function basicPasswordProblems(password: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push(PasswordProblem.TOO_SHORT);
  if (password.length > PASSWORD_MAX_LENGTH) problems.push(PasswordProblem.TOO_LONG);
  if (COMMON_PASSWORDS.has(password.toLowerCase())) problems.push(PasswordProblem.TOO_COMMON);
  return problems;
}

/**
 * Every rule for a new password. `loginId` is the user's normalised Login ID; `currentPassword`
 * is what the user typed as their current password (equal to the generated one on first login).
 */
export function newPasswordProblems(
  newPassword: string,
  context: { loginId: string; currentPassword?: string },
): PasswordProblem[] {
  const problems = basicPasswordProblems(newPassword);
  if (normaliseLoginId(newPassword) === context.loginId) {
    problems.push(PasswordProblem.SAME_AS_LOGIN_ID);
  }
  if (context.currentPassword !== undefined && newPassword === context.currentPassword) {
    problems.push(PasswordProblem.SAME_AS_CURRENT);
  }
  return problems;
}
