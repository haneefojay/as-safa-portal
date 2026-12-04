import type ExcelJS from 'exceljs';
import { IMPORT_MAX_FILE_BYTES, IMPORT_MAX_ROWS, normaliseHeader } from '@asafa/shared';
import { type ColumnDef, headerIndex, type ImportMapping } from './mappings/column';
import {
  assertXlsxBytes,
  type CellScalar,
  cellScalar,
  cellText,
  invalidFile,
  loadWorkbook,
} from './import-workbook';

/** The header is looked for in the first rows (some schools put a title above it). */
const HEADER_SEARCH_ROWS = 10;
const MIN_HEADER_MATCHES = 2;

export interface SheetRow {
  /** The row number the Admin sees in Excel. */
  rowNumber: number;
  /** Cell texts aligned with `ParsedSheet.headers`. */
  raw: string[];
  /** Cell values (before text conversion) aligned with `headers`; dates and numbers kept. */
  values: CellScalar[];
}

export interface ParsedSheet<F extends string> {
  sheetName: string;
  /** The file's own header texts, in column order (empty header cells left out). */
  headers: string[];
  /** Field → position in `headers`, for the columns the mapping knows. */
  positions: Map<F, number>;
  columns: Map<F, ColumnDef<F>>;
  rows: SheetRow[];
}

function pickSheet(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const wanted = normaliseHeader(name);
  const named = workbook.worksheets.find((sheet) => normaliseHeader(sheet.name) === wanted);
  const sheet = named ?? workbook.worksheets.find((s) => s.state === 'visible');
  if (!sheet) throw invalidFile('This workbook has no sheets.');
  return sheet;
}

function rowTexts(sheet: ExcelJS.Worksheet, rowNumber: number, width: number): CellScalar[] {
  const row = sheet.getRow(rowNumber);
  const values: CellScalar[] = [];
  for (let col = 1; col <= width; col += 1) values.push(cellScalar(row.getCell(col).value));
  return values;
}

/**
 * Reads the student or teacher sheet: checks the file, finds the header row, maps headers to
 * fields and returns non-blank data rows. Whole-file problems are 400 `INVALID_FILE`.
 */
export async function parseImportFile<F extends string>(
  buffer: Buffer,
  mapping: ImportMapping<F>,
): Promise<ParsedSheet<F>> {
  if (buffer.length > IMPORT_MAX_FILE_BYTES) {
    throw invalidFile(
      'The file is larger than 5 MB. Remove pictures and other sheets, then try again.',
    );
  }
  assertXlsxBytes(buffer);
  const workbook = await loadWorkbook(buffer);
  const sheet = pickSheet(workbook, mapping.sheetName);
  const index = headerIndex(mapping);
  const width = Math.max(sheet.actualColumnCount, sheet.columnCount);

  let headerRow = 0;
  let headerCells: CellScalar[] = [];
  for (let r = 1; r <= Math.min(HEADER_SEARCH_ROWS, sheet.rowCount); r += 1) {
    const cells = rowTexts(sheet, r, width);
    const matches = cells.filter((c) => index.has(normaliseHeader(cellText(c)))).length;
    if (matches >= MIN_HEADER_MATCHES) {
      headerRow = r;
      headerCells = cells;
      break;
    }
  }
  const expected = mapping.columns.filter((c) => c.requiredColumn).map((c) => c.label);
  if (headerRow === 0) {
    throw invalidFile(
      `No header row found on sheet "${sheet.name}". The first row should hold column names: ${expected.join(', ')}.`,
    );
  }

  const headers: string[] = [];
  const sourceColumns: number[] = [];
  const positions = new Map<F, number>();
  const columns = new Map<F, ColumnDef<F>>();
  headerCells.forEach((cell, i) => {
    const text = cellText(cell);
    if (text === '') return;
    const column = index.get(normaliseHeader(text));
    if (column) {
      const previous = positions.get(column.field);
      if (previous !== undefined) {
        throw invalidFile(
          `Two columns are both read as "${column.label}": "${headers[previous]}" and "${text}". Delete or rename one.`,
        );
      }
      positions.set(column.field, headers.length);
      columns.set(column.field, column);
    }
    headers.push(text);
    sourceColumns.push(i);
  });

  const missing = mapping.columns.filter((c) => c.requiredColumn && !positions.has(c.field));
  if (missing.length > 0) {
    const names = missing.map((c) => c.label);
    throw invalidFile(
      `Missing column${names.length > 1 ? 's' : ''}: ${names.join(', ')}. Use the template, or rename the headers.`,
      missing.map((c) => ({ path: ['columns', c.label], message: 'Missing column.' })),
    );
  }

  const rows: SheetRow[] = [];
  for (let r = headerRow + 1; r <= sheet.rowCount; r += 1) {
    const all = rowTexts(sheet, r, width);
    const values = sourceColumns.map((i) => all[i] ?? null);
    const raw = values.map(cellText);
    if (raw.every((text) => text === '')) continue;
    if (rows.length >= IMPORT_MAX_ROWS) {
      throw invalidFile(
        `The sheet has more than ${IMPORT_MAX_ROWS.toLocaleString('en-NG')} rows. Split it into smaller files.`,
      );
    }
    rows.push({ rowNumber: r, raw, values });
  }
  if (rows.length === 0) throw invalidFile(`Sheet "${sheet.name}" has no rows under the header.`);

  return { sheetName: sheet.name, headers, positions, columns, rows };
}
