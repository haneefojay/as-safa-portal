import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '@/lib/contrast';

const css = readFileSync(path.join(import.meta.dirname, 'tokens.css'), 'utf8');
const tokens = new Map(
  [...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]] as const),
);

function token(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`Token --${name} missing from tokens.css`);
  return value;
}

/** WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text and for control boundaries. */
const TEXT = 4.5;
const NON_TEXT = 3;

const textPairs: Array<[foreground: string, background: string]> = [
  ['ink-900', 'paper'],
  ['ink-900', 'canvas'],
  ['ink-900', 'subtle'],
  ['ink-600', 'paper'],
  ['ink-600', 'subtle'],
  ['ink-600', 'brand-50'],
  ['ink-400', 'paper'], // placeholders
  ['brand-700', 'paper'], // links
  ['brand-700', 'brand-50'], // selected nav item
  ['brand-800', 'brand-100'],
  ['brand-900', 'paper'],
  ['paper', 'brand-700'], // primary button
  ['paper', 'brand-800'], // primary button hover
  ['paper', 'danger-600'], // destructive button
  ['success-600', 'success-50'],
  ['warning-600', 'warning-50'],
  ['danger-600', 'danger-50'],
  ['danger-600', 'paper'], // field errors
  ['info-600', 'info-50'],
  ['brand-100', 'brand-900'], // website footer text
  ['paper', 'brand-900'],
];

const nonTextPairs: Array<[foreground: string, background: string]> = [
  ['line-strong', 'paper'], // input, checkbox and switch borders
  ['brand-700', 'paper'], // focus ring
  ['brand-500', 'brand-900'], // indicator on dark
];

describe('design tokens', () => {
  it.each(textPairs)('%s on %s meets AA for text (4.5:1)', (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(nonTextPairs)('%s against %s meets AA for UI components (3:1)', (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('documents that brand-500 and brand-600 are not text colours on white', () => {
    expect(contrastRatio(token('brand-500'), token('paper'))).toBeLessThan(TEXT);
    expect(contrastRatio(token('brand-600'), token('paper'))).toBeLessThan(TEXT);
  });
});
