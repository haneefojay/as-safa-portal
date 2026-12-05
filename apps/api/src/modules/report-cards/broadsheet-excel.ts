import ExcelJS from 'exceljs';
import { type Broadsheet, type BroadsheetCell } from '@asafa/shared';
import { broadsheetName, broadsheetTitle } from './broadsheet';

// Layout constants (keep together so the school's template, Q7, is a change here only).
const TITLE_ROWS = 2;
const FIXED_COLUMNS = [
  { header: 'No.', width: 5 },
  { header: 'Admission Number', width: 16 },
  { header: 'Name', width: 30 },
] as const;
const SUMMARY_COLUMNS = [
  { header: 'Total', width: 8, numFmt: '0' },
  { header: 'Average', width: 9, numFmt: '0.00' },
  { header: 'Position', width: 9, numFmt: '0' },
] as const;
const SUBJECT_WIDTH = { totals: 11, component: 6.5 };
const COMPONENT_LABELS = ['Test 1', 'Test 2', 'Exam', 'Total'] as const;
const NOT_COMPLETE = '—';
const BORDER: Partial<ExcelJS.Borders> = {
  bottom: { style: 'thin', color: { argb: 'FFB9D5F0' } },
};

type Value = string | number | null;

/** The values of one subject's cells for a student: [total] or [T1, T2, Exam, Total]. */
function subjectValues(cell: BroadsheetCell | null, components: boolean): Value[] {
  const width = components ? COMPONENT_LABELS.length : 1;
  if (!cell) return Array<Value>(width).fill(null); // Not offered: empty, not 0.
  const total: Value = cell.total ?? NOT_COMPLETE;
  if (!components || !cell.components) return [total];
  // Components: a number, 'ABS', or null (an empty cell: not entered).
  return [cell.components.test1, cell.components.test2, cell.components.exam, total];
}

/**
 * The broadsheet as Excel (BE-5.3). Values only, never formulas, so the file shows exactly the
 * portal's numbers. Header rows and the name column frozen; prints landscape, fit to width,
 * with the header rows repeated.
 */
export async function buildBroadsheetWorkbook(sheet: Broadsheet): Promise<Buffer> {
  const components = sheet.detail === 'components';
  const perSubject = components ? COMPONENT_LABELS.length : 1;
  const headerRows = components ? 2 : 1;
  const firstDataRow = TITLE_ROWS + headerRows + 1;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = sheet.school.name;
  const ws = workbook.addWorksheet(sheet.class.name.slice(0, 31) || 'Broadsheet', {
    views: [{ state: 'frozen', xSplit: FIXED_COLUMNS.length, ySplit: firstDataRow - 1 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: `${TITLE_ROWS + 1}:${firstDataRow - 1}`,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: {
      oddHeader: `&L${sheet.school.name}&C${broadsheetTitle(sheet)}&R${sheet.published ? 'Published' : 'Not published'}`,
      oddFooter: '&CPage &P of &N',
    },
  });

  // Column widths and number formats.
  const widths: { width: number; numFmt?: string }[] = [
    ...FIXED_COLUMNS.map((c) => ({ width: c.width })),
    ...sheet.subjects.flatMap(() =>
      Array.from({ length: perSubject }, () => ({
        width: components ? SUBJECT_WIDTH.component : SUBJECT_WIDTH.totals,
        numFmt: '0',
      })),
    ),
    ...SUMMARY_COLUMNS.map((c) => ({ width: c.width, numFmt: c.numFmt })),
  ];
  widths.forEach((w, i) => {
    const column = ws.getColumn(i + 1);
    column.width = w.width;
    if (w.numFmt) column.numFmt = w.numFmt;
  });
  const lastColumn = widths.length;
  const firstSubjectColumn = FIXED_COLUMNS.length + 1;
  const firstSummaryColumn = firstSubjectColumn + sheet.subjects.length * perSubject;

  // Title.
  ws.getCell(1, 1).value = `${sheet.school.name}. ${broadsheetTitle(sheet)}`;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(2, 1).value =
    `${sheet.summary.students} students. Class average ${sheet.summary.classAverage?.toFixed(2) ?? NOT_COMPLETE}.` +
    (sheet.published ? '' : ' Results not published.');
  ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF4A5568' } };

  // Header row(s).
  const header = ws.getRow(TITLE_ROWS + 1);
  const subHeader = components ? ws.getRow(TITLE_ROWS + 2) : null;
  FIXED_COLUMNS.forEach((c, i) => (header.getCell(i + 1).value = c.header));
  sheet.subjects.forEach((subject, s) => {
    const col = firstSubjectColumn + s * perSubject;
    header.getCell(col).value = subject.name;
    if (subHeader) {
      COMPONENT_LABELS.forEach((label, k) => (subHeader.getCell(col + k).value = label));
      ws.mergeCells(header.number, col, header.number, col + perSubject - 1);
    }
  });
  SUMMARY_COLUMNS.forEach((c, i) => (header.getCell(firstSummaryColumn + i).value = c.header));
  if (subHeader) {
    // Fixed and summary headers span both header rows.
    for (let col = 1; col <= lastColumn; col += 1) {
      const inSubjects = col >= firstSubjectColumn && col < firstSummaryColumn;
      if (!inSubjects) ws.mergeCells(header.number, col, subHeader.number, col);
    }
  }
  for (const row of [header, subHeader]) {
    if (!row) continue;
    row.font = { bold: true };
    row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.eachCell((cell) => (cell.border = { bottom: { style: 'thin' } }));
  }
  header.height = components ? 18 : 32;

  // Students.
  sheet.students.forEach((student, index) => {
    const values: Value[] = [
      index + 1,
      student.admissionNumber,
      broadsheetName(student),
      ...student.cells.flatMap((cell) => subjectValues(cell, components)),
      student.totalObtained,
      student.average,
      student.position,
    ];
    const row = ws.getRow(firstDataRow + index);
    row.values = values;
    row.eachCell((cell) => (cell.border = BORDER));
    for (let col = firstSubjectColumn; col <= lastColumn; col += 1) {
      row.getCell(col).alignment = { horizontal: 'right' };
    }
  });

  // Per-subject class average, highest and lowest (under each subject's total column).
  const footerStart = firstDataRow + sheet.students.length + 1;
  const footers: [string, (s: Broadsheet['subjects'][number]) => number | null, string][] = [
    ['Class average', (s) => s.classAverage, '0.00'],
    ['Highest', (s) => s.highest, '0'],
    ['Lowest', (s) => s.lowest, '0'],
  ];
  footers.forEach(([label, value, numFmt], i) => {
    const row = ws.getRow(footerStart + i);
    row.getCell(3).value = label;
    row.getCell(3).font = { bold: true };
    sheet.subjects.forEach((subject, s) => {
      const cell = row.getCell(firstSubjectColumn + s * perSubject + perSubject - 1);
      cell.value = value(subject);
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    });
  });
  const classAverageRow = ws.getRow(footerStart);
  classAverageRow.getCell(firstSummaryColumn + 1).value = sheet.summary.classAverage;

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
