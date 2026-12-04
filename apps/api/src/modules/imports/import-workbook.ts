import ExcelJS from 'exceljs';
import { unzipSync } from 'fflate';
import { ErrorCode, type ErrorDetail } from '@asafa/shared';
import { AppException } from '../../infra/http/app.exception';

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Uncompressed size cap: a 5 MB upload must not expand into gigabytes (zip bomb). */
const MAX_UNCOMPRESSED_BYTES = 60 * 1024 * 1024;

export type CellScalar = string | number | boolean | Date | null;

export function invalidFile(message: string, details?: ErrorDetail[]): AppException {
  return new AppException(400, ErrorCode.INVALID_FILE, message, details);
}

/**
 * `.xlsx` is a zip: it starts with `PK`. Old `.xls` files and CSVs renamed to `.xlsx` are
 * refused with a message that says what to do.
 */
export function assertXlsxBytes(buffer: Buffer): void {
  if (buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11) {
    throw invalidFile(
      'This is an old Excel file (.xls). In Excel choose File → Save As → Excel Workbook (.xlsx), then upload that file.',
    );
  }
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw invalidFile(
      'Only Excel workbooks (.xlsx) can be imported. If this is a CSV file, open it in Excel and save it as an Excel Workbook (.xlsx).',
    );
  }
  let total = 0;
  try {
    unzipSync(buffer, {
      filter: (file) => {
        total += file.originalSize;
        return false; // read sizes only; nothing is decompressed here
      },
    });
  } catch {
    throw invalidFile('This file is damaged or is not an Excel workbook (.xlsx).');
  }
  if (total > MAX_UNCOMPRESSED_BYTES) {
    throw invalidFile(
      'This workbook is too large to import. Keep only the student or teacher list.',
    );
  }
}

export async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    // ExcelJS's typings name an older Buffer type; the runtime takes any Node Buffer.
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw invalidFile('This file could not be read as an Excel workbook (.xlsx).');
  }
  return workbook;
}

/** The value behind a cell: rich text, formulas and hyperlinks unwrapped; errors are blank. */
export function cellScalar(value: ExcelJS.CellValue): CellScalar {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map((part) => part.text).join('');
    if ('formula' in value || 'sharedFormula' in value) {
      const result = (value as ExcelJS.CellFormulaValue).result;
      if (result === undefined || result === null) return null;
      if (typeof result === 'object' && !(result instanceof Date)) return null; // #N/A etc.
      return result;
    }
    if ('hyperlink' in value) return value.text;
    if ('error' in value) return null;
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** As the Admin would read it: dates `DD/MM/YYYY`, whole numbers without `.0` or exponent. */
export function cellText(value: CellScalar): string {
  if (value === null) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${pad(value.getUTCDate())}/${pad(value.getUTCMonth() + 1)}/${value.getUTCFullYear()}`;
  }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value.toFixed(0) : String(value);
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return value.trim();
}

/** The workbook as `.xlsx` bytes. */
export async function workbookToBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data);
}
