import {
  ABSENT,
  type ComponentScore,
  SCORE_LIMITS,
  type ScoreComponent,
  isValidComponentValue,
} from '@asafa/shared';

/** What a score cell holds after parsing what the teacher typed. */
export type ParsedCell =
  { ok: true; value: ComponentScore } | { ok: false; message: string; short: string };

/**
 * Text typed into a score cell → a score, `ABS` or nothing (ADR-0010, Q13, Q18).
 * `a`, `ab`, `abs` (any case) mean absent. Limits come from `SCORE_LIMITS`; whole numbers only.
 */
export function parseScore(component: ScoreComponent, text: string): ParsedCell {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (/^a(bs?)?$/i.test(trimmed)) return { ok: true, value: ABSENT };
  const max = SCORE_LIMITS[component];
  if (/^-/.test(trimmed)) {
    return { ok: false, message: `Must be between 0 and ${max}.`, short: 'min 0' };
  }
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) {
    return { ok: false, message: 'Type a whole number, or ABS if absent.', short: 'number or ABS' };
  }
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isInteger(value)) {
    return { ok: false, message: 'Whole numbers only.', short: 'whole numbers' };
  }
  if (!isValidComponentValue(component, value)) {
    return { ok: false, message: `Must be between 0 and ${max}.`, short: `max ${max}` };
  }
  return { ok: true, value };
}

/**
 * Tidies a cell as the teacher types, so `a` shows `ABS` straight away and typing digits after
 * `ABS` replaces it. Anything else is left as typed (and highlighted if invalid).
 */
export function normaliseTyped(text: string): string {
  if (/^a[abs]*$/i.test(text)) return ABSENT;
  const afterAbs = /^ABS[abs]*(\d+)$/i.exec(text);
  if (afterAbs) return afterAbs[1] ?? '';
  return text;
}

/** A stored score → the text shown in its cell. */
export function cellText(value: ComponentScore): string {
  if (value === null) return '';
  return value === ABSENT ? ABSENT : String(value);
}
