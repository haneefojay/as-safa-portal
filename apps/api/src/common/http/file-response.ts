import { StreamableFile } from '@nestjs/common';
import { type Response } from 'express';

export const PDF_CONTENT_TYPE = 'application/pdf';
export const ZIP_CONTENT_TYPE = 'application/zip';
export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * A generated file (report card, broadsheet, export). Never cached by browsers or proxies:
 * it is students' personal data. `fileName` must already be safe ASCII (see `safeFileName`).
 */
export function fileResponse(
  res: Response,
  file: { type: string; fileName: string; body: Buffer; disposition?: 'inline' | 'attachment' },
): StreamableFile {
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(file.body, {
    type: file.type,
    length: file.body.length,
    disposition: `${file.disposition ?? 'attachment'}; filename="${file.fileName.replace(/["\\\r\n]/g, '')}"`,
  });
}

/**
 * `["Bello", "Aisha", "First Term", "2026/2027"]` → `Bello_Aisha_First_Term_2026-2027`.
 * Accents dropped, anything outside `[A-Za-z0-9_-]` removed, so the header is always valid.
 */
export function safeFileName(parts: readonly string[], extension: string): string {
  const base = parts
    .map((part) =>
      part
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/\//g, '-')
        .replace(/\s+/g, '_')
        .replace(/[^A-Za-z0-9_-]/g, ''),
    )
    .filter(Boolean)
    .join('_')
    .slice(0, 120);
  return `${base || 'file'}.${extension}`;
}
