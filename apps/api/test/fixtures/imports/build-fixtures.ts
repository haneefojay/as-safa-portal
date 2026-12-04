/**
 * Builds the BE-3 import fixtures in this folder (made-up people, no real students).
 * Run after changing it:  pnpm --filter @asafa/api fixtures:imports
 * (Node 24 runs this file directly, stripping the types; paths are relative to apps/api.)
 *
 * The e2e tests expect these classes and departments to exist:
 *   classes "JSS1 A" (JSS), "Primary 3" (PRIMARY), "SS1 A" (SSS); departments "Science", "Business".
 * Replace with the school's anonymised sample when it arrives (Q4).
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ExcelJS from 'exceljs';

type Cell = string | number | Date | null;

const OUT_DIR = resolve('test', 'fixtures', 'imports');

const STUDENT_HEADERS = [
  'Student ID',
  'Admission Number',
  'First name',
  'Middle name',
  'Last name',
  'Date of birth',
  'Parent phone',
  'Class',
  'Department',
  'Home address',
  'State of origin',
  'Residency',
];

async function write(
  name: string,
  sheetName: string,
  headers: string[],
  rows: Cell[][],
  options: { titleRow?: string; blankRowsAfter?: number[] } = {},
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  if (options.titleRow) {
    sheet.addRow([options.titleRow]);
    sheet.addRow([]);
  }
  sheet.addRow(headers);
  rows.forEach((row, i) => {
    sheet.addRow(row);
    if (options.blankRowsAfter?.includes(i)) sheet.addRow([]);
  });
  const buffer = await workbook.xlsx.writeBuffer();
  writeFileSync(join(OUT_DIR, name), Buffer.from(buffer));
}

const FIRST_NAMES = ['Aisha', 'Tunde', 'Ngozi', 'Ibrahim', 'Funke', 'Emeka', 'Zainab', 'Segun'];
const LAST_NAMES = ['Bello', 'Adeyemi', 'Okafor', 'Musa', 'Balogun', 'Eze', 'Lawal', 'Ogunleye'];

const student = (
  n: number,
  overrides: Partial<Record<(typeof STUDENT_HEADERS)[number], Cell>> = {},
): Cell[] => {
  const base: Record<string, Cell> = {
    'Student ID': `FX/${String(n).padStart(4, '0')}`,
    'Admission Number': `ADM-${String(n).padStart(4, '0')}`,
    'First name': FIRST_NAMES[n % 8] ?? 'Aisha',
    'Middle name': n % 3 === 0 ? 'Oluwaseun' : '',
    'Last name': LAST_NAMES[n % 8] ?? 'Bello',
    'Date of birth': `${String((n % 27) + 1).padStart(2, '0')}/0${(n % 9) + 1}/2013`,
    'Parent phone': `0803${String(1000000 + n).slice(-7)}`,
    Class: 'JSS1 A',
    Department: '',
    'Home address': `${n} Ayo Street, Agbara`,
    'State of origin': 'Ogun',
    Residency: 'Day',
    ...overrides,
  };
  return STUDENT_HEADERS.map((h) => base[h] ?? null);
};

async function main(): Promise<void> {
  // 1. All valid: 6 rows across JSS, Primary and SS (with department).
  await write('students-clean.xlsx', 'Students', STUDENT_HEADERS, [
    student(1),
    student(2, { Residency: 'Boarding' }),
    student(3, { Class: 'Primary 3' }),
    student(4, { Class: 'SS1 A', Department: 'Science' }),
    student(5, { Class: 'ss1a', Department: 'business' }),
    student(6, { Residency: '' }),
  ]);

  // 2. Five good rows and five bad rows, one per error type.
  await write('students-errors.xlsx', 'Students', STUDENT_HEADERS, [
    student(11),
    student(12),
    student(13, { 'Parent phone': '0123' }), // not a Nigerian mobile
    student(14, { 'Date of birth': '31/02/2013' }), // impossible date
    student(15),
    student(16, { Class: 'JSS 9' }), // unknown class
    student(17, { 'Last name': '' }), // required value missing
    student(18),
    student(19, { 'State of origin': 'Lagoss' }), // not a state
    student(20),
  ]);

  // 3. In-file duplicates: row 4 repeats row 2's Admission Number, row 5 repeats row 3's Student ID.
  await write('students-duplicates.xlsx', 'Students', STUDENT_HEADERS, [
    student(21),
    student(22),
    student(23, { 'Admission Number': 'ADM-0021' }),
    student(24, { 'Student ID': 'FX/0022' }),
  ]);

  // 4. Against the DB (the test creates ADM-0031 with Student ID FX/0031 and ADM-0032 with FX/9999):
  //    row 2 = update (both identifiers match), row 3 = conflict (FX/0032 is free but ADM-0032
  //    belongs to a student with another Student ID), row 4 = new.
  await write('students-conflicts.xlsx', 'Students', STUDENT_HEADERS, [
    student(31, {
      'First name': 'AMINAT',
      'Home address': '5 New Road, Agbara',
      Class: 'Primary 3',
    }),
    student(32),
    student(33),
  ]);

  // 5. Messy but valid: title row above the header, header aliases, Excel date cells and
  //    serial numbers, phones as numbers and in several formats, blank rows, odd casing.
  await write(
    'students-formats.xlsx',
    'Sheet1',
    [
      'Student No',
      'Adm No',
      'FIRSTNAME',
      'Other Names',
      'Surname',
      'DOB',
      "Parent's Phone Number",
      'Class Name',
      'Dept',
      'Address',
      'State',
      'Day/Boarding',
    ],
    [
      [
        'FX/0041',
        'ADM-0041',
        'CHIOMA',
        '',
        'NWOSU',
        new Date(Date.UTC(2013, 2, 14)),
        8031234541,
        'jss 1a',
        '',
        '  4  Okafor   Close ',
        'anambra',
        'day',
      ],
      [
        'FX/0042',
        'ADM-0042',
        'kemi',
        'ade',
        'johnson',
        41_349,
        '+234 803 123 4542',
        'JSS1 A',
        '',
        '9 Main Road',
        'LAGOS STATE',
        'BOARDER',
      ],
      [
        'FX/0043',
        'ADM-0043',
        "o'neil",
        '',
        'McDonald',
        '4/3/2013',
        '2348031234543',
        'Primary 3',
        '',
        '3 Lake View',
        'Abuja',
        '',
      ],
      [
        'FX/0044',
        'ADM-0044',
        'Femi',
        '',
        'Ade-Bayo',
        '2013-07-01',
        '0803-123-4544',
        'SS1 A',
        'science',
        '1 Hill Top',
        'Akwa-Ibom',
        'Boarding',
      ],
    ],
    { titleRow: 'AS-SAFA ACADEMY STUDENT LIST 2026/2027', blankRowsAfter: [1] },
  );

  // 6. Teachers: 3 valid, 1 invalid phone, 1 in-file duplicate phone.
  await write(
    'teachers-mixed.xlsx',
    'Teachers',
    ['Teacher ID', 'First name', 'Last name', 'Phone'],
    [
      ['T101', 'Kehinde', 'Adeyemi', '08051230101'],
      ['T102', 'BOLA', 'ahmed', 8051230102],
      ['ASA/T/103', 'Grace', 'Okon', '+2348051230103'],
      ['T104', 'Yusuf', 'Garba', '12345'],
      ['T105', 'Halima', 'Sani', '0805 123 0101'],
    ],
  );

  // 7. A CSV renamed to .xlsx (must be refused).
  writeFileSync(
    join(OUT_DIR, 'csv-renamed.xlsx'),
    `${STUDENT_HEADERS.join(',')}\nFX/0001,ADM-0001,Aisha,,Bello,01/01/2013,08031000001,JSS1 A,,1 Ayo Street,Ogun,Day\n`,
  );
}

main().catch((error: unknown) => {
  // eslint-disable-next-line no-console -- a dev script: the error is the only output
  console.error(error);
  process.exit(1);
});
