import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

/**
 * The Fake SMS provider's outbox (`FAKE_SMS_OUTBOX_FILE`, never set in production): one JSON line
 * per text the worker "sent". The only place a test can read a parent link, as a parent would.
 */
export const OUTBOX_FILE = process.env.FAKE_SMS_OUTBOX_FILE;

type OutboxLine = { to: string; message: string; ref: string; at: string };

export async function readOutbox(): Promise<OutboxLine[]> {
  if (!OUTBOX_FILE) throw new Error('FAKE_SMS_OUTBOX_FILE is not set');
  const text = await readFile(OUTBOX_FILE, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as OutboxLine);
}

/** Waits for the worker to send a text after the first `after` lines that matches. */
export async function waitForText(after: number, match: (line: OutboxLine) => boolean) {
  let found: OutboxLine | undefined;
  await expect
    .poll(
      async () => {
        found = (await readOutbox()).slice(after).find(match);
        return found !== undefined;
      },
      { message: 'the worker sends the text', timeout: 20_000 },
    )
    .toBe(true);
  return found!;
}

/** The token of the parent link in a results text. */
export function linkToken(message: string): string {
  const token = /\/r\/([0-9A-Za-z]{22})\b/.exec(message)?.[1];
  expect(token, message).toBeDefined();
  return token!;
}
