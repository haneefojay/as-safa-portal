import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { IMPORT_MAX_ROWS, type ImportType, NIGERIAN_STATES } from '@asafa/shared';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { type ImportMapping } from './mappings/column';
import { studentsMapping } from './mappings/students.mapping';
import { teachersMapping } from './mappings/teachers.mapping';
import { workbookToBuffer } from './import-workbook';

/** Rows that carry the dropdowns. More rows can be typed; they are just not validated by Excel. */
const VALIDATED_ROWS = 1500;
const LISTS_SHEET = 'Lists';
const HEADER_FILL = 'FF0F3D2E';
const HEADER_FONT = 'FFFFFFFF';

export function mappingFor(type: ImportType): ImportMapping {
  return type === 'STUDENTS' ? studentsMapping : teachersMapping;
}

interface ListColumn {
  title: string;
  values: readonly string[];
}

const col = (n: number) => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26))
    s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

/**
 * BE-3.1 templates (ADR-0012): the data sheet with a frozen header row and dropdowns, an
 * Instructions sheet with an example row, and a hidden Lists sheet the dropdowns read from.
 * The example lives on the Instructions sheet so it is never imported by mistake.
 */
@Injectable()
export class ImportTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async build(type: ImportType): Promise<Buffer> {
    const mapping = mappingFor(type);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'As-Safa Academy portal';
    workbook.created = new Date();

    const data = workbook.addWorksheet(mapping.sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    data.columns = mapping.columns.map((c) => ({
      header: c.label,
      key: c.field,
      width: c.width,
      ...(c.textFormat ? { style: { numFmt: '@' } } : {}),
    }));
    const header = data.getRow(1);
    header.font = { bold: true, color: { argb: HEADER_FONT } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    header.alignment = { vertical: 'middle' };
    header.height = 20;

    this.addInstructions(workbook, mapping, type);

    const lists = type === 'STUDENTS' ? await this.studentLists() : [];
    if (lists.length > 0) {
      const sheet = workbook.addWorksheet(LISTS_SHEET, { state: 'hidden' });
      lists.forEach((list, i) => {
        const c = i + 1;
        sheet.getCell(1, c).value = list.title;
        list.values.forEach((value, r) => {
          sheet.getCell(r + 2, c).value = value;
        });
        const field = LIST_FIELDS[list.title];
        const position = mapping.columns.findIndex((m) => m.field === field);
        if (position < 0 || list.values.length === 0) return;
        const range = `${LISTS_SHEET}!$${col(c)}$2:$${col(c)}$${list.values.length + 1}`;
        for (let r = 2; r <= VALIDATED_ROWS + 1; r += 1) {
          data.getCell(r, position + 1).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [range],
            showErrorMessage: true,
            errorStyle: 'warning',
            errorTitle: 'Not in the list',
            error: `Choose a value from the list (${list.title}).`,
          };
        }
      });
    }
    return workbookToBuffer(workbook);
  }

  private async studentLists(): Promise<ListColumn[]> {
    const [classes, departments] = await Promise.all([
      this.prisma.schoolClass.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { name: true },
      }),
      this.prisma.department.findMany({ orderBy: { name: 'asc' }, select: { name: true } }),
    ]);
    return [
      { title: 'Classes', values: classes.map((c) => c.name) },
      { title: 'Departments', values: departments.map((d) => d.name) },
      { title: 'Residency', values: ['Day', 'Boarding'] },
      { title: 'States', values: NIGERIAN_STATES },
    ];
  }

  private addInstructions(workbook: ExcelJS.Workbook, mapping: ImportMapping, type: ImportType) {
    const sheet = workbook.addWorksheet('Instructions');
    sheet.columns = [{ width: 20 }, { width: 12 }, { width: 70 }, { width: 22 }];
    const who = type === 'STUDENTS' ? 'students' : 'teachers';
    const lines = [
      `How to fill this template (${who})`,
      '',
      `1. Type one ${type === 'STUDENTS' ? 'student' : 'teacher'} per row on the "${mapping.sheetName}" sheet, under the header row. Do not change the headers.`,
      `2. At most ${IMPORT_MAX_ROWS.toLocaleString('en-NG')} rows per file. Blank rows are ignored.`,
      '3. Upload the file on the portal. You will see every problem before anything is saved.',
      '4. Fix the rows with problems (download "rows with errors"), and upload them again.',
      type === 'STUDENTS'
        ? '5. Students are put in their class for the current session. Login ID = Admission Number.'
        : '5. Login ID = Teacher ID. The phone number is for contact only.',
      '6. After the import, download the login details once. They are deleted after 1 hour.',
      '',
    ];
    for (const line of lines) sheet.addRow([line]);
    sheet.getRow(1).font = { bold: true, size: 14 };

    const tableHeader = sheet.addRow(['Column', 'Required', 'How to fill it', 'Example']);
    tableHeader.font = { bold: true };
    for (const c of mapping.columns) {
      const required = c.help.startsWith('Required') ? 'Yes' : 'No';
      const row = sheet.addRow([c.label, required, c.help, c.example]);
      row.alignment = { wrapText: true, vertical: 'top' };
    }
  }
}

/** Lists sheet title → mapped field it validates. */
const LIST_FIELDS: Record<string, string> = {
  Classes: 'className',
  Departments: 'departmentName',
  Residency: 'residency',
  States: 'stateOfOrigin',
};
