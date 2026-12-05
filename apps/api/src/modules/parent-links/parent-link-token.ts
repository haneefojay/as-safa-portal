import { createHash, randomBytes } from 'node:crypto';
import { PARENT_TOKEN_LENGTH } from '@asafa/shared';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const TOKEN_PATTERN = new RegExp(`^[0-9A-Za-z]{${PARENT_TOKEN_LENGTH}}$`);

/** 16 bytes in base62, left-padded to 22 characters (62^22 > 2^128). */
export function encodeBase62(bytes: Buffer): string {
  let value = BigInt(`0x${bytes.toString('hex') || '0'}`);
  let out = '';
  while (value > 0n) {
    out = ALPHABET[Number(value % 62n)] + out;
    value /= 62n;
  }
  return out.padStart(PARENT_TOKEN_LENGTH, '0');
}

/** A new parent results token (ADR-0014): ~128 random bits, 22 characters. */
export function generateParentToken(): string {
  return encodeBase62(randomBytes(16));
}

/** Only this is stored (`ParentLink.tokenHash`). */
export function hashParentToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Cheap check before touching the database: anything else is a plain 404. */
export function isParentTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}
