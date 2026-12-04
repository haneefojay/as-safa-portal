import {
  IMPORT_MAX_FILE_BYTES,
  IMPORT_MAX_ROWS,
  type ImportBatch,
  type ImportCommitMode,
  type ImportRow,
  type ImportRowError,
  type ImportRowStatus,
  type ImportStatus,
  type ImportSummary,
  type ImportType,
} from '@asafa/shared';

/** FE-3.1 import wizard: the rules and wording that do not depend on React. */

export const IMPORT_STEPS = ['Upload', 'Review', 'Done'] as const;

/** `?type=` in `/admin/imports/new` ↔ the API's import type. */
export const IMPORT_TYPE_PARAM: Record<ImportType, 'students' | 'teachers'> = {
  STUDENTS: 'students',
  TEACHERS: 'teachers',
};

export function importTypeFromParam(value: string | string[] | undefined): ImportType | null {
  if (value === 'students') return 'STUDENTS';
  if (value === 'teachers') return 'TEACHERS';
  return null;
}

export function newImportHref(type: ImportType): string {
  return `/admin/imports/new?type=${IMPORT_TYPE_PARAM[type]}`;
}

export function templateHref(type: ImportType): string {
  return `/api/v1/imports/templates/${IMPORT_TYPE_PARAM[type]}.xlsx`;
}

/** "student" / "students", "teacher" / "teachers". */
export function importNoun(type: ImportType, count = 2): string {
  const singular = type === 'STUDENTS' ? 'student' : 'teacher';
  return count === 1 ? singular : `${singular}s`;
}

/** "1 student", "1,240 students". */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString('en-NG')} ${count === 1 ? singular : plural}`;
}

export const IMPORT_TYPE_LABEL: Record<ImportType, string> = {
  STUDENTS: 'Students',
  TEACHERS: 'Teachers',
};

export const IMPORT_STATUS_LABEL: Record<ImportStatus, string> = {
  STAGED: 'Waiting for review',
  COMMITTED: 'Imported',
  EXPIRED: 'Expired',
};

export const ROW_STATUS_LABEL: Record<ImportRowStatus, string> = {
  valid: 'To create',
  update: 'To update',
  invalid: 'Has errors',
  duplicate: 'Duplicate',
};

/** The columns that identify a row in the preview (the full row is in the spreadsheet). */
export const KEY_COLUMNS: Record<ImportType, { id: string; label: string }[]> = {
  STUDENTS: [
    { id: 'Admission Number', label: 'Admission Number' },
    { id: 'Class', label: 'Class' },
  ],
  TEACHERS: [
    { id: 'Teacher ID', label: 'Teacher ID' },
    { id: 'Phone', label: 'Phone' },
  ],
};

/** `Bello, Aisha` from the row's cells, as names are shown in lists. */
export function rowName(row: Pick<ImportRow, 'cells'>): string {
  const first = row.cells['First name']?.trim() ?? '';
  const last = row.cells['Last name']?.trim() ?? '';
  if (first && last) return `${last}, ${first}`;
  return last || first;
}

/** "Parent phone: Not a valid Nigerian mobile number." */
export function formatRowError(error: ImportRowError): string {
  return error.column ? `${error.column}: ${error.message}` : error.message;
}

/** How many rows "Import" writes in this mode. */
export function commitCount(summary: ImportSummary, mode: ImportCommitMode): number {
  return summary.creates + (mode === 'create-and-update' ? summary.updates : 0);
}

export type CredentialsState =
  /** Not committed, or the import created no logins. */
  | 'none'
  | 'available'
  | 'downloaded'
  /** The hour passed before anyone downloaded them. */
  | 'expired';

export function credentialsState(
  batch: Pick<
    ImportBatch,
    'status' | 'credentialsAvailableUntil' | 'credentialsDownloadedAt' | 'commitResult'
  >,
  now: Date = new Date(),
): CredentialsState {
  if (batch.status !== 'COMMITTED') return 'none';
  if (batch.credentialsDownloadedAt) return 'downloaded';
  if (!batch.credentialsAvailableUntil) return 'none';
  return new Date(batch.credentialsAvailableUntil) <= now ? 'expired' : 'available';
}

const MB = 1024 * 1024;

/**
 * What is wrong with a chosen file before it is sent, or null. The API checks again (magic
 * bytes, header row, row count); this only saves a slow upload of a file that cannot work.
 */
export function checkImportFile(file: Pick<File, 'name' | 'size'>): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls') || name.endsWith('.csv')) {
    return 'That is not an .xlsx file. In Excel, choose File, Save As, Excel Workbook (.xlsx), then upload the saved file.';
  }
  if (!name.endsWith('.xlsx')) {
    return 'Choose an Excel workbook (.xlsx). Download the template above if you need one.';
  }
  if (file.size === 0) return 'That file is empty. Check you saved it, then choose it again.';
  if (file.size > IMPORT_MAX_FILE_BYTES) {
    return `That file is ${(file.size / MB).toFixed(1)} MB. The limit is ${IMPORT_MAX_FILE_BYTES / MB} MB: remove pictures or extra sheets, or split it into two files.`;
  }
  return null;
}

export const IMPORT_LIMITS_TEXT = `Excel .xlsx only, up to ${IMPORT_MAX_FILE_BYTES / MB} MB and ${IMPORT_MAX_ROWS.toLocaleString('en-NG')} rows.`;
