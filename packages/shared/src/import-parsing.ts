import { isIsoDate } from './dates.js';
import { NIGERIAN_STATES, type NigerianState } from './nigerian-states.js';

/**
 * Pure helpers for reading the school's spreadsheets (ADR-0012, BE-3.2). The API's column
 * mappings use them; the web app can use them to explain a value.
 */

/** Header aliases compare without case, spaces or punctuation: "Parent's Phone No." = "parentsphoneno". */
export function normaliseHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Class names compare without case or spaces: `jss 1a` = `JSS1 A`. */
export function normaliseClassName(name: string): string {
  return name.toUpperCase().replace(/\s+/g, '');
}

/** Trim and collapse runs of white space (including line breaks inside a cell) to one space. */
export function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * `ADEBAYO` and `adebayo` become `Adebayo`; `o'neil-smith` becomes `O'Neil-Smith`. A value
 * already in mixed case (`McDonald`, `DeLight`) is kept as typed.
 */
export function titleCaseName(value: string): string {
  const name = collapseSpaces(value);
  const hasUpper = /\p{Lu}/u.test(name);
  const hasLower = /\p{Ll}/u.test(name);
  if (hasUpper && hasLower) return name;
  return name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, letter: string) => {
    return sep + letter.toUpperCase();
  });
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/**
 * Excel's 1900 date system counts a 29 Feb 1900 that never existed, so from serial 61
 * (1 Mar 1900) on, day 0 is 30 Dec 1899. Earlier serials are refused (no pupil was born then).
 */
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
const MIN_EXCEL_SERIAL = 61;
/** 31 Dec 2099. */
const MAX_EXCEL_SERIAL = 73_415;

const pad = (n: number) => String(n).padStart(2, '0');

function isoFromParts(year: number, month: number, day: number): string | null {
  const iso = `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
  return isIsoDate(iso) ? iso : null;
}

/** An Excel date serial (the number behind a date-formatted cell) to `YYYY-MM-DD`. */
export function excelSerialToIsoDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < MIN_EXCEL_SERIAL || serial > MAX_EXCEL_SERIAL)
    return null;
  const date = new Date(EXCEL_EPOCH_UTC + Math.floor(serial) * MS_PER_DAY);
  return isoFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

const DAY_FIRST = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

/**
 * A date of birth as the school types it, to `YYYY-MM-DD`, or `null` if it is not a real date.
 *
 * - A number is an Excel date serial. A date cell holds one whatever its display format,
 *   so it is never ambiguous.
 * - Text is read day first: `14/03/2012`, `4/3/2012`, `04-03-2012`, `04.03.2012`. Nigeria
 *   writes dates day first, and the template stores this column as text so Excel does not
 *   reinterpret it in a US locale.
 * - `2012-03-14` (ISO) is accepted too.
 * - A `Date` (from a spreadsheet library) is read in UTC, which is how date cells are decoded.
 */
export function parseImportDate(value: string | number | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return isoFromParts(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number') return excelSerialToIsoDate(value);

  const text = value.trim();
  if (text === '') return null;
  if (/^\d+(\.\d+)?$/.test(text)) return excelSerialToIsoDate(Number(text));
  const iso = ISO.exec(text);
  if (iso) return isoFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dayFirst = DAY_FIRST.exec(text);
  if (dayFirst) return isoFromParts(Number(dayFirst[3]), Number(dayFirst[2]), Number(dayFirst[1]));
  return null;
}

const STATE_ALIASES: Record<string, NigerianState> = {
  abuja: 'FCT',
  fctabuja: 'FCT',
  federalcapitalterritory: 'FCT',
  nassarawa: 'Nasarawa',
};

const STATE_BY_KEY = new Map<string, NigerianState>(
  NIGERIAN_STATES.map((state) => [normaliseHeader(state), state]),
);

/** `lagos`, `LAGOS STATE`, `Akwa-Ibom`, `Abuja` → the canonical name, or `null`. */
export function matchNigerianState(value: string): NigerianState | null {
  const key = normaliseHeader(value).replace(/state$/, '');
  if (key === '') return null;
  return STATE_BY_KEY.get(key) ?? STATE_ALIASES[key] ?? null;
}

const RESIDENCY_BY_KEY: Record<string, 'DAY' | 'BOARDING'> = {
  day: 'DAY',
  d: 'DAY',
  daystudent: 'DAY',
  dayscholar: 'DAY',
  boarding: 'BOARDING',
  boarder: 'BOARDING',
  b: 'BOARDING',
  boardingstudent: 'BOARDING',
};

/** `Day` / `Boarding` (and common variants) → `DAY` / `BOARDING`; blank → `DAY`; else `null`. */
export function matchResidency(value: string): 'DAY' | 'BOARDING' | null {
  const key = normaliseHeader(value);
  if (key === '') return 'DAY';
  return RESIDENCY_BY_KEY[key] ?? null;
}
