import sharp from 'sharp';

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const PHOTO_MAX_WIDTH = 600;

/** The part of a multer file we use (avoids a dependency on @types/multer). */
export interface UploadedPhoto {
  buffer: Buffer;
  size: number;
}

/** JPEG, PNG or WebP by magic bytes, whatever the file name or Content-Type says (ADR-0018). */
export function detectImageType(data: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg';
  if (
    data.length >= 8 &&
    data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('latin1') === 'RIFF' &&
    data.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/**
 * Re-encode to WebP, at most 600 px wide, rotated per EXIF and with all metadata (EXIF, GPS)
 * dropped: sharp keeps none unless asked. Throws if the bytes are not a decodable image.
 */
export async function normalisePhoto(data: Buffer): Promise<Buffer> {
  return sharp(data, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: PHOTO_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}
