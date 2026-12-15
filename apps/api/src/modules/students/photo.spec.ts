import sharp from 'sharp';
import { CARD_PHOTO, cardPhoto, detectImageType, normalisePhoto } from './photo';

describe('student photos', () => {
  it('detects types by magic bytes', async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#0a0' } })
      .png()
      .toBuffer();
    const jpeg = await sharp(png).jpeg().toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    expect(detectImageType(png)).toBe('png');
    expect(detectImageType(jpeg)).toBe('jpeg');
    expect(detectImageType(webp)).toBe('webp');
    expect(detectImageType(Buffer.from('MZ\x90\x00 this is an exe'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });

  it('re-encodes to WebP at most 600 px wide and strips EXIF', async () => {
    const big = await sharp({
      create: { width: 1200, height: 900, channels: 3, background: '#123456' },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-location' } } })
      .toBuffer();
    const out = await normalisePhoto(big);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(600);
    expect(meta.exif).toBeUndefined();
    expect(out.toString('latin1')).not.toContain('secret-location');
  });

  it('rejects bytes that only look like an image', async () => {
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('not really a jpeg')]);
    await expect(normalisePhoto(fake)).rejects.toThrow();
  });

  it('makes a small 3:4 JPEG copy for the report card', async () => {
    const landscape = await normalisePhoto(
      await sharp({ create: { width: 1200, height: 900, channels: 4, background: '#88aa22aa' } })
        .png()
        .toBuffer(),
    );
    const out = await cardPhoto(landscape);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([CARD_PHOTO.width, CARD_PHOTO.height]);
    expect(meta.exif).toBeUndefined();
    expect(out.length).toBeLessThan(30 * 1024);
  });
});
