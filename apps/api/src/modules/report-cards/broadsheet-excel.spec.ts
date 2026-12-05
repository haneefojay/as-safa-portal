import ExcelJS from 'exceljs';
import { buildBroadsheetWorkbook } from './broadsheet-excel';
import { buildBroadsheetFixture } from './render/broadsheet.fixture';

async function open(buffer: Buffer): Promise<ExcelJS.Worksheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook.worksheets[0]!;
}

describe('buildBroadsheetWorkbook', () => {
  it('writes the same values as the broadsheet, with no formulas', async () => {
    const sheet = buildBroadsheetFixture(5, 8);
    const ws = await open(await buildBroadsheetWorkbook(sheet));
    expect(ws.getCell(1, 1).value).toBe('As-Safa Academy. Broadsheet: SS2 A, First Term 2026/2027');
    expect(ws.getRow(3).getCell(4).value).toBe(sheet.subjects[0]?.name);

    sheet.students.forEach((student, i) => {
      const row = ws.getRow(4 + i);
      expect(row.getCell(1).value).toBe(i + 1);
      expect(row.getCell(2).value).toBe(student.admissionNumber);
      student.cells.forEach((cell, s) => {
        expect(row.getCell(4 + s).value).toBe(cell === null ? null : (cell.total ?? '—'));
      });
      expect(row.getCell(9).value).toBe(student.totalObtained);
      expect(row.getCell(10).value).toBe(student.average);
      expect(row.getCell(11).value).toBe(student.position);
    });
    // Student 0 does not offer subject 2: an empty cell, not 0.
    expect(ws.getRow(4).getCell(5).value).toBeNull();

    ws.eachRow((row) =>
      row.eachCell((cell) => expect(cell.type).not.toBe(ExcelJS.ValueType.Formula)),
    );
  });

  it('adds class average, highest and lowest under each subject', async () => {
    const sheet = buildBroadsheetFixture(3, 4);
    const ws = await open(await buildBroadsheetWorkbook(sheet));
    const footer = 4 + sheet.students.length + 1;
    expect(ws.getRow(footer).getCell(3).value).toBe('Class average');
    expect(ws.getRow(footer).getCell(4).value).toBe(sheet.subjects[0]?.classAverage);
    expect(ws.getRow(footer + 1).getCell(4).value).toBe(sheet.subjects[0]?.highest);
    expect(ws.getRow(footer + 2).getCell(4).value).toBe(sheet.subjects[0]?.lowest);
  });

  it('freezes the header and name column and prints landscape, fit to width', async () => {
    const ws = await open(await buildBroadsheetWorkbook(buildBroadsheetFixture(5, 3)));
    expect(ws.views[0]).toMatchObject({ state: 'frozen', xSplit: 3, ySplit: 3 });
    expect(ws.pageSetup).toMatchObject({
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '3:3',
    });
    expect(ws.headerFooter.oddHeader).toContain('As-Safa Academy');
  });

  it('writes Test 1, Test 2, Exam and Total per subject with detail=components', async () => {
    const sheet = buildBroadsheetFixture(2, 5, 'components');
    const ws = await open(await buildBroadsheetWorkbook(sheet));
    expect(ws.views[0]).toMatchObject({ ySplit: 4 });
    expect([4, 5, 6, 7].map((c) => ws.getRow(4).getCell(c).value)).toEqual([
      'Test 1',
      'Test 2',
      'Exam',
      'Total',
    ]);
    // Student 3 was absent for Test 2 in the first subject.
    const components = sheet.students[3]!.cells[0]!.components!;
    expect([4, 5, 6, 7].map((c) => ws.getRow(5 + 3).getCell(c).value)).toEqual([
      components.test1,
      'ABS',
      components.exam,
      sheet.students[3]!.cells[0]!.total,
    ]);
  });
});
