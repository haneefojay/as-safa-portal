import { join } from 'node:path';
import PDFDocument from 'pdfkit';

/**
 * Fonts bundled in apps/api/assets/fonts: Geist, one family for everything (design system
 * v0.4), so the PDFs match the portal. `display*` are the heavier weights used for titles.
 */
const FONT_DIR = join(__dirname, '..', '..', '..', 'assets', 'fonts');
export const PDF_FONTS = {
  display: join(FONT_DIR, 'Geist-SemiBold.ttf'),
  displayBold: join(FONT_DIR, 'Geist-Bold.ttf'),
  body: join(FONT_DIR, 'Geist-Regular.ttf'),
  medium: join(FONT_DIR, 'Geist-Medium.ttf'),
  semibold: join(FONT_DIR, 'Geist-SemiBold.ttf'),
  bold: join(FONT_DIR, 'Geist-Bold.ttf'),
} as const;

/**
 * Design tokens (apps/web/src/styles/tokens.css; provisional palette, Q27). Keep in step with
 * `--brand-600`, `--brand-900`, `--ink-900`, `--ink-600` there. Print: thin brand lines only,
 * no ink-heavy fills.
 */
export const PDF_COLOR = {
  brand: '#2E73B8',
  brandDark: '#163C61',
  ink: '#0F1B2D',
  inkMuted: '#4A5568',
  line: '#B9D5F0',
  /** `--brand-50`: table header and bar tracks only (light, so it costs little ink). */
  fill: '#EEF5FC',
  watermark: '#D9DEE5',
} as const;

/** A4 in PDF points (1/72 inch). */
export const A4 = { width: 595.28, height: 841.89 } as const;

/**
 * Fits `value` on one line of `width`: shrinks the font down to `minSize`, then cuts it with
 * "…". Sets the font size on `doc` and returns the text to write (PDFKit would wrap instead).
 */
export function fitLine(
  doc: PDFKit.PDFDocument,
  value: string,
  width: number,
  size: number,
  minSize: number,
): string {
  let fontSize = size;
  while (fontSize > minSize && doc.fontSize(fontSize).widthOfString(value) > width) {
    fontSize = Math.max(minSize, fontSize - 0.5);
  }
  doc.fontSize(fontSize);
  if (doc.widthOfString(value) <= width) return value;
  let cut = value;
  while (cut.length > 1 && doc.widthOfString(`${cut}…`) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Builds a PDF in memory: `draw` writes the pages; resolves with the bytes. */
export function renderPdf(
  options: PDFKit.PDFDocumentOptions,
  draw: (doc: PDFKit.PDFDocument) => void,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument(options);
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc);
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
