import {
  encodeBase62,
  generateParentToken,
  hashParentToken,
  isParentTokenFormat,
} from './parent-link-token';

describe('parent link tokens', () => {
  it('are 22 base62 characters and different every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => generateParentToken()));
    expect(tokens.size).toBe(200);
    for (const token of tokens) {
      expect(token).toMatch(/^[0-9A-Za-z]{22}$/);
      expect(isParentTokenFormat(token)).toBe(true);
    }
  });

  it('encodes the largest and smallest 16-byte values in 22 characters', () => {
    expect(encodeBase62(Buffer.alloc(16, 0xff))).toHaveLength(22);
    expect(encodeBase62(Buffer.alloc(16, 0))).toBe('0'.repeat(22));
    expect(encodeBase62(Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 61]))).toBe(
      `${'0'.repeat(21)}z`,
    );
  });

  it('hashes with sha256 hex', () => {
    expect(hashParentToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it.each(['', 'short', `${'a'.repeat(21)}!`, 'a'.repeat(23), `${'a'.repeat(21)}/`])(
    'rejects %p',
    (token) => {
      expect(isParentTokenFormat(token)).toBe(false);
    },
  );
});
