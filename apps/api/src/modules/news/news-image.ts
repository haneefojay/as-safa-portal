import sharp from 'sharp';
import { NEWS_IMAGE_MAX_WIDTH } from '@asafa/shared';

/** The part of a multer file we use. */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

/**
 * Re-encode a news image to WebP at most 1600 px wide (BE-8.1), rotated per EXIF and with all
 * metadata (EXIF, GPS) dropped: sharp keeps none unless asked. Throws if the bytes are not a
 * decodable image.
 */
export async function normaliseNewsImage(data: Buffer): Promise<Buffer> {
  return sharp(data, { failOn: 'error', limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: NEWS_IMAGE_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
}
