import ExcelJS from 'exceljs';
import { zipSync } from 'fflate';
import { A4, PDF_COLOR, PDF_FONTS, renderPdf } from '../../infra/pdf/pdf.util';
import { type IssuedCredential } from './import.types';
import { workbookToBuffer } from './import-workbook';

/** Printed on slips. TODO(content): read from school settings when they exist (BE-5). */
export const SCHOOL_NAME = 'As-Safa Academy';

/** 10 cut-out slips per A4 page (2 across, 5 down). */
export const SLIPS_PER_PAGE = 10;
const SLIP = { columns: 2, rows: 5, margin: 24, padding: 14 } as const;
const SLIP_WIDTH = (A4.width - SLIP.margin * 2) / SLIP.columns;
const SLIP_HEIGHT = (A4.height - SLIP.margin * 2) / SLIP.rows;

export interface CredentialSheetContext {
  schoolName: string;
  /** Where to log in, printed on each slip (e.g. `portal.assafa.sch.ng`). */
  portalHost: string;
}

/** Class order first (as the slips are cut and handed out per class), then name. */
export function sortCredentials(credentials: IssuedCredential[]): IssuedCredential[] {
  return [...credentials].sort(
    (a, b) =>
      a.className.localeCompare(b.className, 'en', { numeric: true }) ||
      a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
}

export async function buildCredentialsWorkbook(credentials: IssuedCredential[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Logins', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: 'Name', key: 'name', width: 32 },
    { header: 'Class', key: 'className', width: 12 },
    { header: 'Login ID', key: 'loginId', width: 18, style: { numFmt: '@' } },
    { header: 'Temporary password', key: 'password', width: 20, style: { numFmt: '@' } },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const credential of sortCredentials(credentials)) sheet.addRow(credential);
  return workbookToBuffer(workbook);
}

function drawSlip(
  doc: PDFKit.PDFDocument,
  credential: IssuedCredential,
  context: CredentialSheetContext,
  x: number,
  y: number,
): void {
  doc
    .save()
    .lineWidth(0.6)
    .dash(4, { space: 3 })
    .strokeColor(PDF_COLOR.inkMuted)
    .rect(x, y, SLIP_WIDTH, SLIP_HEIGHT)
    .stroke()
    .undash()
    .restore();

  const left = x + SLIP.padding;
  const width = SLIP_WIDTH - SLIP.padding * 2;
  let cursor = y + SLIP.padding;
  /** One line, never wrapped: long names shrink to fit (down to 8 pt), then are cut with "…". */
  const line = (text: string, font: string, size: number, color: string, spacing = 0) => {
    doc.font(font).fillColor(color);
    let fitted = text;
    let fontSize = size;
    const fits = () =>
      doc.fontSize(fontSize).widthOfString(fitted, { characterSpacing: spacing }) <= width;
    while (!fits() && fontSize > 8) fontSize -= 0.5;
    while (!fits() && fitted.length > 1) fitted = `${fitted.slice(0, -2)}…`;
    doc
      .fontSize(fontSize)
      .text(fitted, left, cursor, { lineBreak: false, characterSpacing: spacing });
    cursor += size * 1.3;
  };

  line(`${context.schoolName} · Portal login`, PDF_FONTS.display, 10, PDF_COLOR.brandDark);
  cursor += 2;
  line(credential.name, PDF_FONTS.semibold, 12, PDF_COLOR.ink);
  if (credential.className) line(credential.className, PDF_FONTS.body, 9, PDF_COLOR.inkMuted);
  cursor += 4;
  line('Login ID', PDF_FONTS.medium, 8, PDF_COLOR.inkMuted);
  line(credential.loginId, PDF_FONTS.bold, 13, PDF_COLOR.ink, 0.5);
  line('Temporary password', PDF_FONTS.medium, 8, PDF_COLOR.inkMuted);
  line(credential.password, PDF_FONTS.bold, 15, PDF_COLOR.ink, 2);

  doc.font(PDF_FONTS.body).fontSize(7.5).fillColor(PDF_COLOR.inkMuted);
  doc.text(
    `Log in at ${context.portalHost}. You will be asked to choose a new password straight away. Keep this slip private.`,
    left,
    y + SLIP_HEIGHT - SLIP.padding - 20,
    { width },
  );
}

/** A4 sheets of dashed cut-out slips: name, class, Login ID and temporary password. */
export function buildCredentialSlips(
  credentials: IssuedCredential[],
  context: CredentialSheetContext,
): Promise<Buffer> {
  const sorted = sortCredentials(credentials);
  return renderPdf(
    {
      size: 'A4',
      margin: SLIP.margin,
      autoFirstPage: false,
      info: { Title: `${context.schoolName}: login slips`, Author: context.schoolName },
    },
    (doc) => {
      sorted.forEach((credential, i) => {
        const slot = i % SLIPS_PER_PAGE;
        if (slot === 0) doc.addPage({ size: 'A4', margin: SLIP.margin });
        const x = SLIP.margin + (slot % SLIP.columns) * SLIP_WIDTH;
        const y = SLIP.margin + Math.floor(slot / SLIP.columns) * SLIP_HEIGHT;
        drawSlip(doc, credential, context, x, y);
      });
    },
  );
}

export const CREDENTIALS_ZIP_ENTRIES = ['credentials.xlsx', 'credential-slips.pdf'] as const;

/** Both formats in one zip, so downloading one can never lose the other (BE-3.3). */
export async function buildCredentialsZip(
  credentials: IssuedCredential[],
  context: CredentialSheetContext,
): Promise<Buffer> {
  const [xlsx, pdf] = await Promise.all([
    buildCredentialsWorkbook(credentials),
    buildCredentialSlips(credentials, context),
  ]);
  const zipped = zipSync({
    'credentials.xlsx': new Uint8Array(xlsx),
    'credential-slips.pdf': new Uint8Array(pdf),
  });
  return Buffer.from(zipped);
}
