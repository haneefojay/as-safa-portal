import { type ImportMapping } from './column';

export type StudentImportField =
  | 'studentNumber'
  | 'admissionNumber'
  | 'firstName'
  | 'middleName'
  | 'lastName'
  | 'dateOfBirth'
  | 'parentPhone'
  | 'className'
  | 'departmentName'
  | 'homeAddress'
  | 'stateOfOrigin'
  | 'residency';

/**
 * Student spreadsheet columns (brief §5.3, Q4 working default). When the school's sample
 * spreadsheet arrives, add its headers to `aliases` here; nothing else changes.
 */
export const studentsMapping: ImportMapping<StudentImportField> = {
  sheetName: 'Students',
  columns: [
    {
      field: 'studentNumber',
      label: 'Student ID',
      aliases: ['student no', 'student number', 'student id no', 'std id'],
      requiredColumn: true,
      kind: 'text',
      textFormat: true,
      help: "Required. The school's Student ID. Letters, digits, spaces, '.', '-' and '/'.",
      example: 'ASA/2026/0142',
      width: 16,
    },
    {
      field: 'admissionNumber',
      label: 'Admission Number',
      aliases: ['adm no', 'admission no', 'adm number', 'admission num', 'reg no'],
      requiredColumn: true,
      kind: 'text',
      textFormat: true,
      help: "Required. The student's Login ID. Must not look like a phone number.",
      example: 'ADM/0142',
      width: 18,
    },
    {
      field: 'firstName',
      label: 'First name',
      aliases: ['firstname', 'first names', 'given name', 'other name'],
      requiredColumn: true,
      kind: 'name',
      help: 'Required.',
      example: 'Aisha',
      width: 16,
    },
    {
      field: 'middleName',
      label: 'Middle name',
      aliases: ['middlename', 'other names', 'middle names'],
      requiredColumn: false,
      kind: 'name',
      help: 'Optional.',
      example: 'Temitope',
      width: 16,
    },
    {
      field: 'lastName',
      label: 'Last name',
      aliases: ['lastname', 'surname', 'family name'],
      requiredColumn: true,
      kind: 'name',
      help: 'Required.',
      example: 'Bello',
      width: 16,
    },
    {
      field: 'dateOfBirth',
      label: 'Date of birth',
      aliases: ['dob', 'd.o.b', 'birth date', 'date of birth (dd/mm/yyyy)'],
      requiredColumn: true,
      kind: 'date',
      textFormat: true,
      help: 'Required. Day first: DD/MM/YYYY, e.g. 14/03/2012.',
      example: '14/03/2012',
      width: 14,
    },
    {
      field: 'parentPhone',
      label: 'Parent phone',
      aliases: [
        'guardian phone',
        "parent's phone number",
        'parent phone number',
        'parents phone',
        'phone',
        'phone number',
        'guardian phone number',
      ],
      requiredColumn: true,
      kind: 'text',
      textFormat: true,
      help: 'Required. A Nigerian mobile number: 0803 123 4567, 803…, 234803… or +234….',
      example: '0803 123 4567',
      width: 16,
    },
    {
      field: 'className',
      label: 'Class',
      aliases: ['class name', 'current class', 'class/arm'],
      requiredColumn: true,
      kind: 'text',
      help: 'Required. Exactly as in the class list (spaces and capitals do not matter).',
      example: 'JSS1 A',
      width: 12,
    },
    {
      field: 'departmentName',
      label: 'Department',
      aliases: ['dept', 'arm of study'],
      requiredColumn: false,
      kind: 'text',
      help: 'SS classes only: Science, Business or Humanities (as in the department list). Leave blank for other classes.',
      example: '',
      width: 14,
    },
    {
      field: 'homeAddress',
      label: 'Home address',
      aliases: ['address', 'residential address', 'home addr'],
      requiredColumn: true,
      kind: 'text',
      help: 'Required.',
      example: '12 Ayo Street, Agbara',
      width: 30,
    },
    {
      field: 'stateOfOrigin',
      label: 'State of origin',
      aliases: ['state', 'soo', 'state of orign'],
      requiredColumn: true,
      kind: 'state',
      help: 'Required. A Nigerian state, or FCT.',
      example: 'Ogun',
      width: 16,
    },
    {
      field: 'residency',
      label: 'Residency',
      aliases: ['day/boarding', 'boarding status', 'day or boarding'],
      requiredColumn: false,
      kind: 'residency',
      help: 'Day or Boarding. Blank means Day.',
      example: 'Day',
      width: 12,
    },
  ],
};
