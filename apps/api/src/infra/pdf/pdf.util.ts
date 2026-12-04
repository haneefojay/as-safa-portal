import { join } from 'node:path';
import PDFDocument from 'pdfkit';

/** Fonts bundled in apps/api/assets/fonts (design system: Fraunces display, Plus Jakarta Sans body). */
const FONT_DIR = join(__dirname, '..', '..', '..', 'assets', 'fonts');
export const PDF_FONTS = {
  display: join(FONT_DIR, 'Fraunces-SemiBold.ttf'),
  displayBold: join(FONT_DIR, 'Fraunces-Bold.ttf'),
  body: join(FONT_DIR, 'PlusJakartaSans-Regular.ttf'),
  medium: join(FONT_DIR, 'PlusJakartaSans-Medium.ttf'),
  semibold: join(FONT_DIR, 'PlusJakartaSans-SemiBold.ttf'),
  bold: join(FONT_DIR, 'PlusJakartaSans-Bold.ttf'),
} as const;

/** Design tokens (docs/design/design-system.md). Print: navy lines only, no ink-heavy fills. */
export const PDF_COLOR = {
  navy: '#0B1F3A',
  navyLine: '#1C4078',
  gold: '#C9A227',
  ink: '#1A1A17',
  inkMuted: '#57564F',
} as const;

/** A4 in PDF points (1/72 inch). */
export const A4 = { width: 595.28, height: 841.89 } as const;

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
