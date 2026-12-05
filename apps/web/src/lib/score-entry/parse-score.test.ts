import { describe, expect, it } from 'vitest';
import { cellText, normaliseTyped, parseScore } from './parse-score';

describe('parseScore', () => {
  it('reads empty as not entered and a/ab/abs in any case as ABS', () => {
    expect(parseScore('test1', '')).toEqual({ ok: true, value: null });
    expect(parseScore('test1', '  ')).toEqual({ ok: true, value: null });
    for (const text of ['a', 'A', 'ab', 'abs', 'ABS', ' Abs ']) {
      expect(parseScore('exam', text)).toEqual({ ok: true, value: 'ABS' });
    }
  });

  it('accepts whole numbers up to the component limit', () => {
    expect(parseScore('test1', '0')).toEqual({ ok: true, value: 0 });
    expect(parseScore('test1', '20')).toEqual({ ok: true, value: 20 });
    expect(parseScore('exam', '60')).toEqual({ ok: true, value: 60 });
    expect(parseScore('test2', '07')).toEqual({ ok: true, value: 7 });
  });

  it('rejects out-of-range, negative, decimal and other text with the limit', () => {
    expect(parseScore('test1', '21')).toMatchObject({ ok: false, short: 'max 20' });
    expect(parseScore('exam', '61')).toMatchObject({ ok: false, short: 'max 60' });
    expect(parseScore('test1', '-1')).toMatchObject({ ok: false, short: 'min 0' });
    expect(parseScore('test1', '12.5')).toMatchObject({
      ok: false,
      message: 'Whole numbers only.',
    });
    expect(parseScore('test1', 'x')).toMatchObject({ ok: false, short: 'number or ABS' });
  });
});

describe('normaliseTyped', () => {
  it('turns a typed a into ABS and lets digits replace ABS', () => {
    expect(normaliseTyped('a')).toBe('ABS');
    expect(normaliseTyped('ABSs')).toBe('ABS');
    expect(normaliseTyped('ABS1')).toBe('1');
    expect(normaliseTyped('ABS15')).toBe('15');
    expect(normaliseTyped('15')).toBe('15');
    expect(normaliseTyped('x')).toBe('x');
  });
});

describe('cellText', () => {
  it('shows scores, ABS and nothing', () => {
    expect(cellText(14)).toBe('14');
    expect(cellText(0)).toBe('0');
    expect(cellText('ABS')).toBe('ABS');
    expect(cellText(null)).toBe('');
  });
});
