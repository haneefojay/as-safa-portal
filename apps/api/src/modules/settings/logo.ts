import sharp from 'sharp';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const LOGO_MAX_SIZE = 512;

/** The part of a multer file we use. */
export interface UploadedLogo {
  buffer: Buffer;
  size: number;
}

/**
 * Re-encode to PNG within 512×512, metadata dropped (ADR-0018). PNG keeps a transparent
 * crest transparent on the report card. Throws if the bytes are not a decodable image.
 */
export async function normaliseLogo(data: Buffer): Promise<Buffer> {
  return sharp(data, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width: LOGO_MAX_SIZE,
      height: LOGO_MAX_SIZE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 9 })
    .toBuffer();
}
