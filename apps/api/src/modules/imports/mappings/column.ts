import { normaliseHeader } from '@asafa/shared';

/**
 * How one cell is read before the shared Zod schema validates the row:
 * - `text`: trim and collapse spaces.
 * - `name`: as `text`, then title case if typed all upper or all lower case.
 * - `date`: Excel serial, `DD/MM/YYYY`, `D/M/YYYY` or `YYYY-MM-DD` → `YYYY-MM-DD`.
 * - `state`: a Nigerian state matched loosely (`lagos state` → `Lagos`).
 * - `residency`: `Day` / `Boarding`; blank → `Day`.
 * The phone and identifier rules are the shared schema's.
 */
export type ColumnKind = 'text' | 'name' | 'date' | 'state' | 'residency';

export interface ColumnDef<F extends string = string> {
  /** Key in the row object given to the shared schema. */
  field: F;
  /** Template header; also used in error messages ("Parent phone: …"). */
  label: string;
  /** Other headers the school may use. Compared without case, spaces or punctuation. */
  aliases: readonly string[];
  /** The column must exist in the file. Required values are the schema's business. */
  requiredColumn: boolean;
  kind: ColumnKind;
  /** The template stores the column as text (keeps leading zeros; stops Excel re-reading dates). */
  textFormat?: boolean;
  /** Instructions sheet text. */
  help: string;
  /** Example value on the Instructions sheet. */
  example: string;
  width: number;
}

export interface ImportMapping<F extends string = string> {
  /** A sheet with this name is read; otherwise the first sheet. */
  sheetName: string;
  columns: readonly ColumnDef<F>[];
}

/** Header (normalised) → column, from labels and aliases. Throws on a clash (a mapping bug). */
export function headerIndex<F extends string>(
  mapping: ImportMapping<F>,
): Map<string, ColumnDef<F>> {
  const index = new Map<string, ColumnDef<F>>();
  for (const column of mapping.columns) {
    for (const header of [column.label, ...column.aliases]) {
      const key = normaliseHeader(header);
      const existing = index.get(key);
      if (existing && existing !== column) {
        throw new Error(`Header "${header}" maps to both ${existing.field} and ${column.field}`);
      }
      index.set(key, column);
    }
  }
  return index;
}
