import { describe, expect, it } from 'vitest';
import { MAX_PHOTO_BYTES, photoProblem } from './photo-rules';

describe('photoProblem', () => {
  it('accepts JPEG, PNG and WebP up to 3 MB', () => {
    expect(photoProblem({ type: 'image/jpeg', size: MAX_PHOTO_BYTES })).toBeNull();
    expect(photoProblem({ type: 'image/webp', size: 40_000 })).toBeNull();
  });

  it('refuses other types', () => {
    expect(photoProblem({ type: 'application/pdf', size: 1000 })).toBe(
      'Choose a JPEG, PNG or WebP photo.',
    );
    expect(photoProblem({ type: 'image/heic', size: 1000 })).toMatch(/JPEG, PNG or WebP/);
  });

  it('says how big a large photo is', () => {
    expect(photoProblem({ type: 'image/png', size: 4.2 * 1024 * 1024 })).toBe(
      'This photo is 4.2 MB. Choose one under 3 MB.',
    );
  });
});
