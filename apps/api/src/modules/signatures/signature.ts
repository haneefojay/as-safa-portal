import sharp from 'sharp';

/** Largest upload accepted (a phone photo of a signature on paper, or a drawn PNG). */
/** Internal settings key: the head of school's signature (storage key). Not in `SETTING_KEYS`. */
export const HEAD_SIGNATURE_KEY = 'reportCard.headSignatureKey';

export const MAX_SIGNATURE_BYTES = 3 * 1024 * 1024;

/** The stored image fits inside this box (report cards print it about 120 × 40 pt). */
export const SIGNATURE_BOX = { width: 600, height: 200 } as const;

/** Pixels darker than this (0–255, after grayscale) count as ink. */
const INK_THRESHOLD = 150;

/** The part of a multer file we use. */
export interface UploadedSignature {
  buffer: Buffer;
  size: number;
}

export class EmptySignatureError extends Error {
  constructor() {
    super('The signature is empty.');
  }
}

/**
 * Clean a drawn signature or a photo of one on paper (ADR-0021): flatten on white, rotate per
 * EXIF, black-and-white by threshold (so paper shadows drop out), trim the margins, fit in the
 * box and save as a two-colour PNG of a few KB with no metadata. Throws `EmptySignatureError`
 * when nothing is drawn, and sharp's error when the bytes are not an image.
 */
export async function normaliseSignature(data: Buffer): Promise<Buffer> {
  const ink = await sharp(data, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .threshold(INK_THRESHOLD)
    .png()
    .toBuffer();

  const { channels } = await sharp(ink).stats();
  if ((channels[0]?.min ?? 255) === 255) throw new EmptySignatureError();

  // sharp resizes before it extends, so leave room for the 4 px margin.
  return sharp(ink)
    .trim({ background: '#ffffff', threshold: 10 })
    .resize({
      width: SIGNATURE_BOX.width - 8,
      height: SIGNATURE_BOX.height - 8,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .extend({ top: 4, bottom: 4, left: 4, right: 4, background: '#ffffff' })
    .png({ palette: true, colours: 4, compressionLevel: 9 })
    .toBuffer();
}

/** `data:image/png;base64,…` for embedding in a report card view model. */
export function toDataUri(png: Buffer): string {
  return `data:image/png;base64,${png.toString('base64')}`;
}
