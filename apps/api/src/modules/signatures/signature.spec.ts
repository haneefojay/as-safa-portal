import sharp from 'sharp';
import { EmptySignatureError, normaliseSignature, SIGNATURE_BOX } from './signature';

const squiggle = (format: 'png' | 'jpeg', background = '#ffffff') =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500">` +
        `<rect width="100%" height="100%" fill="${background}"/>` +
        `<path d="M100 300 C 200 100, 300 100, 400 300 S 700 450, 900 250" stroke="#111" stroke-width="14" fill="none"/>` +
        `</svg>`,
    ),
  )
    .toFormat(format)
    .toBuffer();

describe('normaliseSignature', () => {
  it('trims, fits the box and returns a small PNG', async () => {
    const png = await normaliseSignature(await squiggle('png'));
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBeLessThanOrEqual(SIGNATURE_BOX.width);
    expect(meta.height).toBeLessThanOrEqual(SIGNATURE_BOX.height);
    expect(png.length).toBeLessThan(15_000);
  });

  it('cleans a grey photo of paper (JPEG) to black on white', async () => {
    const png = await normaliseSignature(await squiggle('jpeg', '#d8d8d0'));
    const { channels } = await sharp(png).stats();
    expect(channels[0]?.max).toBe(255);
    expect(channels[0]?.min).toBeLessThan(60);
  });

  it('rejects a blank drawing', async () => {
    const blank = await sharp({
      create: { width: 300, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    await expect(normaliseSignature(blank)).rejects.toBeInstanceOf(EmptySignatureError);
  });

  it('rejects bytes that are not an image', async () => {
    await expect(normaliseSignature(Buffer.from('not an image'))).rejects.toThrow();
  });
});
