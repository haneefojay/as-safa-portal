import ExcelJS from 'exceljs';

/**
 * Flow 5's student spreadsheet, built per run so its Admission Numbers and Student IDs are new
 * each time (the phone and desktop projects, and reruns against the same database). Made-up
 * people; the class "JSS1" and the current session come from `pnpm db:seed`.
 */
export const STUDENT_HEADERS = [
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

type Student = { first: string; last: string; phone: string; className: string };

export const FLOW5_STUDENTS: Student[] = [
  { first: 'Aisha', last: 'Bello', phone: '0803 123 4567', className: 'JSS1' },
  { first: 'Tunde', last: 'Adeyemi', phone: '8051234567', className: 'JSS1' },
  { first: 'Ngozi', last: 'Okafor', phone: '+2348091234567', className: 'jss 1' },
  // Two rows with errors: a short phone number and a class that does not exist.
  { first: 'Ibrahim', last: 'Musa', phone: '0803 12', className: 'JSS1' },
  { first: 'Funke', last: 'Balogun', phone: '0706 123 4567', className: 'JSS 9' },
];

export const admissionNumber = (stamp: string, n: number) => `I5/${stamp}/${n}`;

/** 5 students (3 valid, 2 with errors) plus a repeat of the first row: a duplicate. */
export async function studentsWithErrors(stamp: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');
  sheet.addRow(STUDENT_HEADERS);
  const rows = FLOW5_STUDENTS.map((s, i) => [
    `S5-${stamp}-${i + 1}`,
    admissionNumber(stamp, i + 1),
    s.first,
    '',
    s.last,
    '14/03/2013',
    s.phone,
    s.className,
    '',
    '12 Igbesa Road, Agbara',
    'Ogun',
    'Day',
  ]);
  for (const row of rows) sheet.addRow(row);
  sheet.addRow(rows[0]!);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/**
 * What the Admin does with "rows with errors": opens it, fixes the cells the Errors column
 * names, and saves it. The Errors column is left in, as a person would.
 */
export async function fixErrorRows(errorsFile: Buffer): Promise<{ file: Buffer; rows: number }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(errorsFile as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0]!;
  const headers = (sheet.getRow(1).values as unknown[]).map((value) =>
    typeof value === 'string' ? value : '',
  );
  const phone = headers.indexOf('Parent phone');
  const className = headers.indexOf('Class');
  let rows = 0;
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    rows += 1;
    row.getCell(phone).value = '0803 765 4321';
    row.getCell(className).value = 'JSS1';
  });
  return { file: Buffer.from(await workbook.xlsx.writeBuffer()), rows };
}
