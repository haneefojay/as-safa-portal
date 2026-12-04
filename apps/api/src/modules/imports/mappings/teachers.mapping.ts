import { type ImportMapping } from './column';

export type TeacherImportField = 'teacherNumber' | 'firstName' | 'lastName' | 'phone';

/** Teacher spreadsheet columns (brief §5.4, ADR-0006). Add the school's headers to `aliases`. */
export const teachersMapping: ImportMapping<TeacherImportField> = {
  sheetName: 'Teachers',
  columns: [
    {
      field: 'teacherNumber',
      label: 'Teacher ID',
      aliases: ['teacher no', 'teacher number', 'staff id', 'staff no', 'staff number'],
      requiredColumn: true,
      kind: 'text',
      textFormat: true,
      help: "Required. The teacher's Login ID, 2–20 letters, digits, '-' or '/' (e.g. T001).",
      example: 'T014',
      width: 14,
    },
    {
      field: 'firstName',
      label: 'First name',
      aliases: ['firstname', 'given name', 'other name'],
      requiredColumn: true,
      kind: 'name',
      help: 'Required.',
      example: 'Kehinde',
      width: 16,
    },
    {
      field: 'lastName',
      label: 'Last name',
      aliases: ['lastname', 'surname', 'family name'],
      requiredColumn: true,
      kind: 'name',
      help: 'Required.',
      example: 'Adeyemi',
      width: 16,
    },
    {
      field: 'phone',
      label: 'Phone',
      aliases: ['phone number', 'mobile', 'mobile number', 'gsm', 'telephone'],
      requiredColumn: true,
      kind: 'text',
      textFormat: true,
      help: 'Required. A Nigerian mobile number, for contact only (not the login).',
      example: '0805 987 6543',
      width: 16,
    },
  ],
};
