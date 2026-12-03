import { randomInt } from 'node:crypto';
import argon2 from 'argon2';
import { GENERATED_PASSWORD_ALPHABET, GENERATED_PASSWORD_LENGTH } from '@asafa/shared';

/** ADR-0005: argon2id, 19 MiB, 2 iterations, 1 lane (OWASP minimum). */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/** 6 characters, no look-alikes, at least one letter and one digit, from a CSPRNG. */
export function generatePassword(): string {
  for (;;) {
    let value = '';
    for (let i = 0; i < GENERATED_PASSWORD_LENGTH; i += 1) {
      value += GENERATED_PASSWORD_ALPHABET[randomInt(GENERATED_PASSWORD_ALPHABET.length)];
    }
    if (/[A-Za-z]/.test(value) && /\d/.test(value)) return value;
  }
}
