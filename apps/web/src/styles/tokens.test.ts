import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_THEME_COLOUR, SITE_IMAGE_COLOURS, SITE_THEME_COLOUR } from '@/config/brand';
import { contrastRatio } from '@/lib/contrast';

function readTokens(file: string): Map<string, string> {
  const css = readFileSync(path.join(import.meta.dirname, file), 'utf8');
  const map = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    if (name && value) map.set(name, value);
  }
  return map;
}

const tokens = readTokens('tokens.css');
/** The website (FE-8): site-theme.css overrides :root inside [data-theme='site']. */
const siteTokens = new Map([...tokens, ...readTokens('site-theme.css')]);

function lookup(map: Map<string, string>, name: string): string {
  const value = map.get(name);
  if (!value) throw new Error(`Token --${name} missing`);
  return value;
}
const token = (name: string) => lookup(tokens, name);
const siteToken = (name: string) => lookup(siteTokens, name);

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

/** Website-only pairs: gold and cream (FE-8). Gold is a fill, never text on a light surface. */
const siteTextPairs: Array<[foreground: string, background: string]> = [
  ['brand-900', 'accent-500'], // Enquire button
  ['brand-900', 'accent-600'], // Enquire button hover
  ['accent-500', 'brand-900'], // gold on the navy footer and hero
  ['accent-200', 'brand-900'],
  ['ink-900', 'accent-50'], // cream band
  ['ink-600', 'accent-50'],
  ['brand-600', 'accent-50'], // links on the cream band
  ['accent-800', 'paper'], // gold-toned text on white
  ['accent-800', 'accent-50'],
];

describe('website palette (site-theme.css)', () => {
  it.each(textPairs)('%s on %s meets AA for text on the website', (fg, bg) => {
    expect(contrastRatio(siteToken(fg), siteToken(bg))).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(siteTextPairs)('%s on %s meets AA for text (4.5:1)', (fg, bg) => {
    expect(contrastRatio(siteToken(fg), siteToken(bg))).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(nonTextPairs)('%s against %s meets AA for UI components on the website', (fg, bg) => {
    expect(contrastRatio(siteToken(fg), siteToken(bg))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('keeps the website browser bar colour in step with --brand-900', () => {
    expect(SITE_THEME_COLOUR.toLowerCase()).toBe(siteToken('brand-900').toLowerCase());
  });

  it('keeps the Open Graph image colours in step with the website tokens', () => {
    expect(SITE_IMAGE_COLOURS.gold.toLowerCase()).toBe(siteToken('accent-500'));
    expect(SITE_IMAGE_COLOURS.cream.toLowerCase()).toBe(siteToken('accent-50'));
  });
});
