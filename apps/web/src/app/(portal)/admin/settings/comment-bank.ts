import { COMMENT_BANK_LINE_MAX, COMMENT_BANK_MAX_LINES } from '@asafa/shared';

export const BANK_MAX_LINES = COMMENT_BANK_MAX_LINES;
export const BANK_MAX_LENGTH = COMMENT_BANK_LINE_MAX;

/** One suggested comment being edited, with a stable key for React and focus. */
export type BankLine = { key: string; text: string };

let nextKey = 0;
export function toBankLines(texts: readonly string[]): BankLine[] {
  return texts.map((text) => {
    nextKey += 1;
    return { key: `line-${nextKey}`, text };
  });
}

/** What will be saved: trimmed, with blank lines dropped. */
export function bankToSave(lines: readonly BankLine[]): string[] {
  return lines.map((line) => line.text.trim()).filter((text) => text !== '');
}

/**
 * Problem per line key: too long, or the same as an earlier line (teachers would see it twice).
 * Blank lines are not problems; they are dropped on save.
 */
export function bankProblems(lines: readonly BankLine[]): Record<string, string> {
  const problems: Record<string, string> = {};
  const seen = new Set<string>();
  for (const line of lines) {
    const text = line.text.trim();
    if (text === '') continue;
    if (text.length > BANK_MAX_LENGTH) {
      problems[line.key] =
        `${text.length - BANK_MAX_LENGTH} characters too long (${text.length} of ${BANK_MAX_LENGTH}).`;
    } else if (seen.has(text.toLowerCase())) {
      problems[line.key] = 'This suggestion is already in the list.';
    }
    seen.add(text.toLowerCase());
  }
  return problems;
}
