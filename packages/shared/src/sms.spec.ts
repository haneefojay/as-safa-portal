import {
  countSegments,
  isGsm7,
  PARENT_TOKEN_LENGTH,
  parentLinkUrl,
  renderSmsTemplate,
  replacedCharacters,
  toGsmSafe,
} from './sms.js';

describe('countSegments', () => {
  it.each([
    [0, 0],
    [1, 1],
    [159, 1],
    [160, 1],
    [161, 2],
    [306, 2],
    [307, 3],
    [459, 3],
    [460, 4],
    [612, 4],
    [613, 5],
  ])('GSM-7 text of %i characters is %i part(s)', (length, segments) => {
    expect(countSegments('a'.repeat(length))).toEqual({
      encoding: 'GSM7',
      characters: length,
      segments,
    });
  });

  it('counts GSM extension characters twice', () => {
    expect(countSegments('€[]{}^~|\\')).toEqual({ encoding: 'GSM7', characters: 18, segments: 1 });
    // 159 plain + one € = 161 places: two parts.
    expect(countSegments(`${'a'.repeat(159)}€`).segments).toBe(2);
  });

  it('one emoji turns the whole message into UCS-2', () => {
    const text = `${'a'.repeat(60)}😀`;
    expect(countSegments(text)).toEqual({ encoding: 'UCS2', characters: 62, segments: 1 });
    expect(countSegments(`${'a'.repeat(69)}😀`)).toEqual({
      encoding: 'UCS2',
      characters: 71,
      segments: 2,
    });
  });

  it.each([
    [70, 1],
    [71, 2],
    [134, 2],
    [135, 3],
  ])('UCS-2 text of %i units is %i part(s)', (length, segments) => {
    expect(countSegments(`ש${'a'.repeat(length - 1)}`).segments).toBe(segments);
  });

  it('accepts accented GSM letters as GSM-7', () => {
    expect(isGsm7('Ñoño é à ü £ ¥ §')).toBe(true);
    expect(isGsm7('ĕ')).toBe(false);
  });
});

describe('toGsmSafe', () => {
  it('replaces curly quotes, dashes, ellipsis and odd spaces', () => {
    const input = '‘Amina’s’ “results” – ready—now… ok';
    const safe = toGsmSafe(input);
    expect(safe).toBe(`'Amina's' "results" - ready-now... ok`);
    expect(isGsm7(safe)).toBe(true);
    expect(countSegments(input).encoding).toBe('UCS2');
    expect(countSegments(safe).encoding).toBe('GSM7');
  });

  it('removes zero-width characters and leaves plain text alone', () => {
    expect(toGsmSafe('a​b')).toBe('ab');
    expect(toGsmSafe('PTA meeting on Friday, 4pm.')).toBe('PTA meeting on Friday, 4pm.');
  });

  it('keeps characters it cannot replace (the count then shows UCS-2)', () => {
    expect(toGsmSafe('Hi 😀')).toBe('Hi 😀');
  });
});

describe('replacedCharacters', () => {
  it('lists each replaced character once, in order', () => {
    expect(replacedCharacters('’a’ — ’')).toEqual(['’', '—']);
    expect(replacedCharacters('plain')).toEqual([]);
  });
});

describe('renderSmsTemplate', () => {
  it('fills the placeholders and makes the text GSM-safe', () => {
    expect(
      renderSmsTemplate('{firstName}’s {term} results are ready: {link}', {
        firstName: 'Amina',
        term: 'First Term',
        link: 'https://asafa.example/r/abc',
      }),
    ).toBe("Amina's First Term results are ready: https://asafa.example/r/abc");
  });

  it('fills a placeholder used twice and leaves unknown ones', () => {
    expect(
      renderSmsTemplate('{firstName} {firstName} {school}', {
        firstName: 'Bola',
        term: 'x',
        link: 'y',
      }),
    ).toBe('Bola Bola {school}');
  });
});

describe('parentLinkUrl', () => {
  it('joins the origin and token with /r/', () => {
    const token = 'a'.repeat(PARENT_TOKEN_LENGTH);
    expect(parentLinkUrl('https://asafa.example/', token)).toBe(`https://asafa.example/r/${token}`);
  });
});
