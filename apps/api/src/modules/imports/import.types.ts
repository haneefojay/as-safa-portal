import {
  type CreateStudentRequest,
  type CreateTeacherRequest,
  type ImportRowError,
  type ImportRowOutcome,
  type ImportRowStatus,
} from '@asafa/shared';

/** A student row ready for `StudentsService.createInTx`, plus the names for slips and warnings. */
export interface StudentRowData extends CreateStudentRequest {
  className: string;
}

export type TeacherRowData = CreateTeacherRequest;

/** One sheet row as stored in `ImportBatch.rows` (jsonb). */
export interface StagedRow<D = StudentRowData | TeacherRowData> {
  rowNumber: number;
  /** The file's cell texts, aligned with `StagedPayload.headers` (for errors.xlsx). */
  raw: string[];
  /** Preview values under template column names; valid phones masked. */
  cells: Record<string, string>;
  status: ImportRowStatus;
  errors: ImportRowError[];
  warnings: string[];
  /** Normalised values; set for `valid` and `update` rows. */
  data: D | null;
  /** The existing Student or Teacher id for `update` rows. */
  matchedId: string | null;
  outcome: ImportRowOutcome | null;
}

export interface StagedPayload<D = StudentRowData | TeacherRowData> {
  headers: string[];
  /** Fields whose columns are in the file; update mode changes only these. */
  fields: string[];
  rows: StagedRow<D>[];
}

/** One generated login, held only encrypted in Redis until the one-time download. */
export interface IssuedCredential {
  name: string;
  /** Class for students, empty for teachers. */
  className: string;
  loginId: string;
  password: string;
}
