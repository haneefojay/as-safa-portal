import { Injectable } from '@nestjs/common';
import { type z } from 'zod';
import {
  admissionNumberSchema,
  collapseSpaces,
  IMPORT_STAGING_HOURS,
  type ImportRowError,
  type ImportSummary,
  type ImportType,
  maskPhone,
  matchNigerianState,
  matchResidency,
  nigerianMobileSchema,
  normaliseClassName,
  parseImportDate,
  studentImportRowSchema,
  studentNumberSchema,
  teacherImportRowSchema,
  teacherNumberSchema,
  titleCaseName,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AcademicService } from '../academic/academic.service';
import { type ColumnDef } from './mappings/column';
import { type StudentImportField } from './mappings/students.mapping';
import { type TeacherImportField } from './mappings/teachers.mapping';
import { mappingFor } from './import-templates.service';
import { type ParsedSheet, parseImportFile, type SheetRow } from './import-parser';
import { invalidFile } from './import-workbook';
import {
  type StagedPayload,
  type StagedRow,
  type StudentRowData,
  type TeacherRowData,
} from './import.types';

/** The uploaded file as multer gives it (only the fields we use; no @types/multer). */
export interface UploadedSpreadsheet {
  buffer: Buffer;
  size: number;
  originalname: string;
}

const HOUR_MS = 60 * 60 * 1000;

const pad = (n: string) => n.padStart(2, '0');
const isoToDayFirst = (iso: string) => {
  const [y, m, d] = iso.split('-') as [string, string, string];
  return `${pad(d)}/${pad(m)}/${y}`;
};

/** `C:\fakepath\Students (2).xlsx` → `Students (2).xlsx`, control characters removed. */
function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (clean || 'upload.xlsx').slice(0, 200);
}

interface ReadRow {
  input: Record<string, unknown>;
  errors: ImportRowError[];
  failed: Set<string>;
  cells: Record<string, string>;
}

/**
 * Reads one row's cells into the object the shared schema expects. Cell-level problems
 * (unreadable date, unknown state, empty required value) are reported here with the
 * column name; the schema then reports everything else.
 */
function readRow<F extends string>(sheet: ParsedSheet<F>, row: SheetRow): ReadRow {
  const input: Record<string, unknown> = {};
  const errors: ImportRowError[] = [];
  const failed = new Set<string>();
  const cells: Record<string, string> = {};
  const fail = (column: ColumnDef, message: string) => {
    errors.push({ column: column.label, message });
    failed.add(column.field);
  };

  for (const [field, position] of sheet.positions) {
    const column = sheet.columns.get(field) as ColumnDef;
    const text = collapseSpaces(row.raw[position] ?? '');
    const value = row.values[position] ?? null;
    cells[column.label] = text;
    const required = column.requiredColumn;
    if (text === '' && required) {
      fail(column, 'Required.');
      input[field] = '';
      continue;
    }
    switch (column.kind) {
      case 'name':
        input[field] = text === '' ? null : titleCaseName(text);
        if (text !== '') cells[column.label] = input[field] as string;
        break;
      case 'date': {
        const iso = parseImportDate(
          typeof value === 'number' || value instanceof Date ? value : text,
        );
        if (iso === null) {
          fail(column, 'Use a real date, day first: DD/MM/YYYY (e.g. 14/03/2012).');
          input[field] = '';
        } else {
          input[field] = iso;
          cells[column.label] = isoToDayFirst(iso);
        }
        break;
      }
      case 'state': {
        const state = matchNigerianState(text);
        if (!state) {
          fail(column, `"${text}" is not a Nigerian state (or FCT).`);
          input[field] = '';
        } else {
          input[field] = state;
          cells[column.label] = state;
        }
        break;
      }
      case 'residency': {
        const residency = matchResidency(text);
        if (!residency) {
          fail(column, 'Use Day or Boarding.');
        } else {
          input[field] = residency;
          cells[column.label] = residency === 'DAY' ? 'Day' : 'Boarding';
        }
        break;
      }
      default:
        input[field] = text === '' ? null : text;
    }
  }
  return { input, errors, failed, cells };
}

/** Zod issues → row errors with column names; fields that already failed are not repeated. */
function schemaErrors<F extends string>(
  sheet: ParsedSheet<F>,
  error: z.ZodError,
  failed: Set<string>,
  labels: Record<string, string>,
): ImportRowError[] {
  const errors: ImportRowError[] = [];
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && failed.has(field)) continue;
    const column =
      typeof field === 'string'
        ? (sheet.columns.get(field as F)?.label ?? labels[field] ?? field)
        : null;
    errors.push({ column, message: issue.message });
  }
  return errors;
}

/** First try at an identifier, for duplicate detection on rows that are otherwise invalid. */
function identifier(schema: z.ZodType<string>, value: unknown): string | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

function emptyRow<D>(row: SheetRow, read: ReadRow): StagedRow<D> {
  return {
    rowNumber: row.rowNumber,
    raw: row.raw,
    cells: read.cells,
    status: 'invalid',
    errors: read.errors,
    warnings: [],
    data: null,
    matchedId: null,
    outcome: null,
  };
}

/** Marks later rows that repeat an identifier of an earlier row as `duplicate`. */
class DuplicateTracker {
  private readonly seen = new Map<string, Map<string, number>>();

  check(label: string, value: string | null, rowNumber: number): ImportRowError | null {
    if (value === null) return null;
    let byValue = this.seen.get(label);
    if (!byValue) {
      byValue = new Map();
      this.seen.set(label, byValue);
    }
    const first = byValue.get(value);
    if (first !== undefined) return { column: label, message: `Same ${label} as row ${first}.` };
    byValue.set(value, rowNumber);
    return null;
  }
}

function maskPhoneCells(row: StagedRow, phone: string | undefined, label: string): void {
  if (phone) row.cells[label] = maskPhone(phone);
}

export function summarise(rows: StagedRow[]): ImportSummary {
  const count = (status: StagedRow['status']) => rows.filter((r) => r.status === status).length;
  const creates = count('valid');
  const updates = count('update');
  return {
    total: rows.length,
    valid: creates + updates,
    invalid: count('invalid'),
    duplicates: count('duplicate'),
    updates,
    creates,
  };
}

const fullName = (first: string, last: string) => `${first} ${last}`;

/**
 * BE-3.2: parse, normalise, validate and stage a spreadsheet. Nothing but the ImportBatch is
 * written; the Admin reviews the result before committing.
 */
@Injectable()
export class ImportStagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly academic: AcademicService,
  ) {}

  async stage(
    auth: AuthContext,
    type: ImportType,
    file: UploadedSpreadsheet | undefined,
  ): Promise<string> {
    if (!file || file.size === 0) throw invalidFile('Choose an Excel file (.xlsx) to upload.');
    const sessionId =
      type === 'STUDENTS' ? (await this.academic.requireCurrentSession(this.prisma)).id : null;

    let payload: StagedPayload;
    let sheetName: string;
    if (type === 'STUDENTS') {
      const sheet = await parseImportFile(file.buffer, mappingFor('STUDENTS'));
      payload = await this.stageStudents(sheet as ParsedSheet<StudentImportField>, sessionId!);
      sheetName = sheet.sheetName;
    } else {
      const sheet = await parseImportFile(file.buffer, mappingFor('TEACHERS'));
      payload = await this.stageTeachers(sheet as ParsedSheet<TeacherImportField>);
      sheetName = sheet.sheetName;
    }

    const batch = await this.prisma.importBatch.create({
      data: {
        type,
        status: 'STAGED',
        fileName: cleanFileName(file.originalname),
        sheetName,
        rows: payload as unknown as Prisma.InputJsonValue,
        summary: summarise(payload.rows),
        createdById: auth.userId,
        expiresAt: new Date(Date.now() + IMPORT_STAGING_HOURS * HOUR_MS),
      },
      select: { id: true },
    });
    return batch.id;
  }

  private async stageStudents(
    sheet: ParsedSheet<StudentImportField>,
    sessionId: string,
  ): Promise<StagedPayload<StudentRowData>> {
    const [classes, departments] = await Promise.all([
      this.prisma.schoolClass.findMany({
        select: { id: true, name: true, level: true, isActive: true },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);
    const classByName = new Map(classes.map((c) => [normaliseClassName(c.name), c]));
    const departmentByName = new Map(departments.map((d) => [normaliseClassName(d.name), d]));
    const label = (field: StudentImportField) => sheet.columns.get(field)?.label ?? field;
    const labels = { className: 'Class', departmentName: 'Department' };
    const duplicates = new DuplicateTracker();

    const rows: StagedRow<StudentRowData>[] = sheet.rows.map((sheetRow) => {
      const read = readRow(sheet, sheetRow);
      const row = emptyRow<StudentRowData>(sheetRow, read);

      const dupErrors = [
        duplicates.check(
          label('studentNumber'),
          identifier(studentNumberSchema, read.input.studentNumber),
          sheetRow.rowNumber,
        ),
        duplicates.check(
          label('admissionNumber'),
          identifier(admissionNumberSchema, read.input.admissionNumber),
          sheetRow.rowNumber,
        ),
      ].filter((e): e is ImportRowError => e !== null);
      if (dupErrors.length > 0) {
        row.status = 'duplicate';
        row.errors = dupErrors;
        return row;
      }

      const parsed = studentImportRowSchema.safeParse(read.input);
      if (!parsed.success) {
        row.errors.push(...schemaErrors(sheet, parsed.error, read.failed, labels));
      }
      if (row.errors.length > 0 || !parsed.success) {
        const phone = identifier(nigerianMobileSchema, read.input.parentPhone);
        maskPhoneCells(row, phone ?? undefined, label('parentPhone'));
        return row;
      }
      const value = parsed.data;
      maskPhoneCells(row, value.parentPhone, label('parentPhone'));

      const schoolClass = classByName.get(normaliseClassName(value.className));
      if (!schoolClass) {
        row.errors.push({
          column: 'Class',
          message: `No class named "${value.className}". Use a name from the class list.`,
        });
      } else if (!schoolClass.isActive) {
        row.errors.push({ column: 'Class', message: `${schoolClass.name} is deactivated.` });
      }
      let departmentId: string | null = null;
      if (schoolClass?.level === 'SSS') {
        if (!value.departmentName) {
          row.errors.push({ column: 'Department', message: 'Required for SS classes.' });
        } else {
          const department = departmentByName.get(normaliseClassName(value.departmentName));
          if (!department) {
            row.errors.push({
              column: 'Department',
              message: `No department named "${value.departmentName}".`,
            });
          } else {
            departmentId = department.id;
          }
        }
      } else if (schoolClass && value.departmentName) {
        row.warnings.push('Department ignored: only SS classes have a department.');
      }
      if (row.errors.length > 0 || !schoolClass) return row;

      const { className: _typed, departmentName: _dept, ...fields } = value;
      row.data = { ...fields, classId: schoolClass.id, departmentId, className: schoolClass.name };
      row.status = 'valid';
      return row;
    });

    await this.matchStudents(rows, sessionId);
    return { headers: sheet.headers, fields: [...sheet.positions.keys()], rows };
  }

  /**
   * Against the database: a row whose Student ID and Admission Number both belong to the same
   * student is an `update`; an identifier that belongs to someone else makes the row invalid.
   */
  private async matchStudents(rows: StagedRow<StudentRowData>[], sessionId: string) {
    const candidates = rows.filter((r) => r.status === 'valid' && r.data);
    if (candidates.length === 0) return;
    const studentNumbers = candidates.map((r) => r.data!.studentNumber);
    const admissionNumbers = candidates.map((r) => r.data!.admissionNumber);
    const [students, users] = await Promise.all([
      this.prisma.student.findMany({
        where: {
          OR: [
            { studentNumber: { in: studentNumbers } },
            { admissionNumber: { in: admissionNumbers } },
          ],
        },
        select: {
          id: true,
          studentNumber: true,
          admissionNumber: true,
          firstName: true,
          lastName: true,
        },
      }),
      this.prisma.user.findMany({
        where: { loginId: { in: admissionNumbers }, role: { not: 'STUDENT' } },
        select: { loginId: true },
      }),
    ]);
    const byStudentNumber = new Map(students.map((s) => [s.studentNumber, s]));
    const byAdmissionNumber = new Map(students.map((s) => [s.admissionNumber, s]));
    const otherLogins = new Set(users.map((u) => u.loginId));

    const updates: StagedRow<StudentRowData>[] = [];
    for (const row of candidates) {
      const data = row.data!;
      const s1 = byStudentNumber.get(data.studentNumber);
      const s2 = byAdmissionNumber.get(data.admissionNumber);
      if (!s1 && !s2) {
        if (otherLogins.has(data.admissionNumber)) {
          this.invalidate(row, 'Admission Number', 'Already the Login ID of a teacher or Admin.');
        }
        continue;
      }
      if (s1 && s2 && s1.id === s2.id) {
        row.status = 'update';
        row.matchedId = s1.id;
        updates.push(row);
        continue;
      }
      if (s1) {
        this.invalidate(
          row,
          'Student ID',
          `Already belongs to ${fullName(s1.firstName, s1.lastName)} (Admission Number ${s1.admissionNumber}).`,
        );
      }
      if (s2) {
        this.invalidate(
          row,
          'Admission Number',
          `Already belongs to ${fullName(s2.firstName, s2.lastName)} (Student ID ${s2.studentNumber}).`,
        );
      }
    }

    if (updates.length === 0) return;
    const enrollments = await this.prisma.enrollment.findMany({
      where: { sessionId, studentId: { in: updates.map((r) => r.matchedId!) } },
      select: {
        studentId: true,
        classId: true,
        departmentId: true,
        schoolClass: { select: { name: true } },
      },
    });
    const byStudent = new Map(enrollments.map((e) => [e.studentId, e]));
    for (const row of updates) {
      const current = byStudent.get(row.matchedId!);
      if (!current) continue;
      if (
        current.classId !== row.data!.classId ||
        current.departmentId !== row.data!.departmentId
      ) {
        row.warnings.push(
          `Class differs: already in ${current.schoolClass.name} this session; the class in the file is ignored. Change it on the student's page.`,
        );
      }
    }
  }

  private async stageTeachers(
    sheet: ParsedSheet<TeacherImportField>,
  ): Promise<StagedPayload<TeacherRowData>> {
    const label = (field: TeacherImportField) => sheet.columns.get(field)?.label ?? field;
    const duplicates = new DuplicateTracker();

    const rows: StagedRow<TeacherRowData>[] = sheet.rows.map((sheetRow) => {
      const read = readRow(sheet, sheetRow);
      const row = emptyRow<TeacherRowData>(sheetRow, read);
      const phone = identifier(nigerianMobileSchema, read.input.phone);
      maskPhoneCells(row, phone ?? undefined, label('phone'));

      const dupErrors = [
        duplicates.check(
          label('teacherNumber'),
          identifier(teacherNumberSchema, read.input.teacherNumber),
          sheetRow.rowNumber,
        ),
        duplicates.check(label('phone'), phone, sheetRow.rowNumber),
      ].filter((e): e is ImportRowError => e !== null);
      if (dupErrors.length > 0) {
        row.status = 'duplicate';
        row.errors = dupErrors;
        return row;
      }

      const parsed = teacherImportRowSchema.safeParse(read.input);
      if (!parsed.success) {
        row.errors.push(...schemaErrors(sheet, parsed.error, read.failed, {}));
      }
      if (row.errors.length > 0 || !parsed.success) return row;
      row.data = parsed.data;
      row.status = 'valid';
      return row;
    });

    await this.matchTeachers(rows);
    return { headers: sheet.headers, fields: [...sheet.positions.keys()], rows };
  }

  private async matchTeachers(rows: StagedRow<TeacherRowData>[]) {
    const candidates = rows.filter((r) => r.status === 'valid' && r.data);
    if (candidates.length === 0) return;
    const [users, byPhoneRows] = await Promise.all([
      this.prisma.user.findMany({
        where: { loginId: { in: candidates.map((r) => r.data!.teacherNumber) } },
        select: {
          loginId: true,
          role: true,
          teacher: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
      }),
      this.prisma.teacher.findMany({
        where: { phone: { in: candidates.map((r) => r.data!.phone) } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          user: { select: { loginId: true } },
        },
      }),
    ]);
    const userByLogin = new Map(users.map((u) => [u.loginId, u]));
    const teacherByPhone = new Map(byPhoneRows.map((t) => [t.phone, t]));

    for (const row of candidates) {
      const data = row.data!;
      const user = userByLogin.get(data.teacherNumber);
      if (user && user.role !== 'TEACHER') {
        this.invalidate(row, 'Teacher ID', 'Already the Login ID of a student or Admin.');
        continue;
      }
      const t1 = user?.teacher ?? null;
      const t2 = teacherByPhone.get(data.phone) ?? null;
      if (!t1 && !t2) continue;
      if (t1 && t2 && t1.id === t2.id) {
        row.status = 'update';
        row.matchedId = t1.id;
        continue;
      }
      if (t1) {
        this.invalidate(
          row,
          'Teacher ID',
          `Already belongs to ${fullName(t1.firstName, t1.lastName)}, whose phone is ${maskPhone(t1.phone)}.`,
        );
      }
      if (t2) {
        this.invalidate(
          row,
          'Phone',
          `Already belongs to ${fullName(t2.firstName, t2.lastName)} (Teacher ID ${t2.user.loginId}).`,
        );
      }
    }
  }

  private invalidate(row: StagedRow, column: string, message: string): void {
    row.status = 'invalid';
    row.data = null;
    row.errors.push({ column, message });
  }
}
