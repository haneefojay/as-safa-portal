import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_THEME_COLOUR } from '@/config/brand';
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
  ['ink-600', 'canvas'],
  ['ink-400', 'subtle'], // placeholders in filled inputs
  ['ink-600', 'warning-50'], // notice body text
  ['ink-600', 'danger-50'],
  ['ink-400', 'paper'], // placeholders
  ['brand-600', 'paper'], // links
  ['brand-600', 'canvas'], // links on the grey page background
  ['brand-700', 'brand-50'], // selected nav item, active tab
  ['brand-800', 'brand-50'], // highlighted menu item
  ['brand-800', 'brand-100'], // avatar initials
  ['brand-900', 'paper'],
  ['paper', 'brand-600'], // primary button
  ['paper', 'brand-700'], // primary button hover
  ['paper', 'brand-800'], // primary button pressed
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
  ['brand-600', 'paper'], // focus ring, active indicators
  ['brand-500', 'paper'], // icons, hover borders
];

describe('design tokens', () => {
  it.each(textPairs)('%s on %s meets AA for text (4.5:1)', (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(nonTextPairs)('%s against %s meets AA for UI components (3:1)', (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('keeps the browser bar colour in step with --brand-600', () => {
    expect(BRAND_THEME_COLOUR.toLowerCase()).toBe(token('brand-600').toLowerCase());
  });
});
