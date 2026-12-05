import { type GradeBand, MAX_TOTAL, validateBands } from '@asafa/shared';

/** One band row as typed: scores stay text until they parse. */
export type BandDraft = {
  key: string;
  minScore: string;
  maxScore: string;
  grade: string;
  remark: string;
};

const GRADE_MAX = 3;
const REMARK_MAX = 40;

let nextKey = 0;
export function newBandKey(): string {
  nextKey += 1;
  return `band-${nextKey}`;
}

export function toDrafts(bands: readonly GradeBand[]): BandDraft[] {
  return bands.map((band) => ({
    key: newBandKey(),
    minScore: String(band.minScore),
    maxScore: String(band.maxScore),
    grade: band.grade,
    remark: band.remark,
  }));
}

function wholeScore(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= MAX_TOTAL ? value : null;
}

/** A row's bands, or null where a score is not a whole number from 0 to 100. */
export function parseDraft(draft: BandDraft): GradeBand | null {
  const minScore = wholeScore(draft.minScore);
  const maxScore = wholeScore(draft.maxScore);
  if (minScore === null || maxScore === null) return null;
  return { minScore, maxScore, grade: draft.grade.trim(), remark: draft.remark.trim() };
}

export type BandCheck = {
  /** Problem per row, by index. */
  rows: Record<number, string>;
  /** Problems with the set as a whole ("No grade covers 40–44."). */
  overall: string[];
  /** The bands to send, highest first, when there are no problems. */
  bands: GradeBand[] | null;
};

/**
 * Row checks first (blank or too long fields, scores that are not whole numbers), then the shared
 * `validateBands` for range, duplicates, gaps and overlaps: the same rules the API applies.
 */
export function checkBands(drafts: readonly BandDraft[]): BandCheck {
  const rows: Record<number, string> = {};
  const parsed: GradeBand[] = [];
  drafts.forEach((draft, index) => {
    const band = parseDraft(draft);
    if (!draft.grade.trim()) rows[index] = 'Enter a grade, such as A.';
    else if (draft.grade.trim().length > GRADE_MAX)
      rows[index] = `A grade is at most ${GRADE_MAX} characters.`;
    else if (!band) rows[index] = `Scores are whole numbers from 0 to ${MAX_TOTAL}.`;
    else if (!draft.remark.trim()) rows[index] = 'Enter a remark, such as Excellent.';
    else if (draft.remark.trim().length > REMARK_MAX)
      rows[index] = `A remark is at most ${REMARK_MAX} characters.`;
    if (band) parsed.push(band);
  });
  if (Object.keys(rows).length > 0) return { rows, overall: [], bands: null };

  const overall: string[] = [];
  for (const problem of validateBands(parsed)) {
    if (problem.index === null) overall.push(problem.message);
    else rows[problem.index] ??= problem.message;
  }
  const ok = overall.length === 0 && Object.keys(rows).length === 0;
  return {
    rows,
    overall,
    bands: ok ? [...parsed].sort((a, b) => b.minScore - a.minScore) : null,
  };
}

export type Segment =
  | { kind: 'band'; from: number; to: number; grade: string; index: number }
  | { kind: 'gap' | 'overlap'; from: number; to: number };

/**
 * The 0–100 line split into runs: covered by exactly one band, by none (gap) or by more than one
 * (overlap). Rows whose scores do not parse are left out, so they show as gaps.
 */
export function bandSegments(drafts: readonly BandDraft[]): Segment[] {
  const bands = drafts.map(parseDraft);
  const segments: Segment[] = [];
  for (let score = 0; score <= MAX_TOTAL; score += 1) {
    const covering = bands.flatMap((band, index) =>
      band && band.minScore <= score && score <= band.maxScore ? [index] : [],
    );
    const last = segments.at(-1);
    if (covering.length === 1) {
      const index = covering[0]!;
      if (last?.kind === 'band' && last.index === index && last.to === score - 1) last.to = score;
      else {
        segments.push({
          kind: 'band',
          from: score,
          to: score,
          grade: bands[index]!.grade || '?',
          index,
        });
      }
    } else {
      const kind = covering.length === 0 ? 'gap' : 'overlap';
      if (last?.kind === kind) last.to = score;
      else segments.push({ kind, from: score, to: score });
    }
  }
  return segments;
}

export function sameBands(drafts: readonly BandDraft[], saved: readonly GradeBand[]): boolean {
  if (drafts.length !== saved.length) return false;
  return drafts.every((draft, index) => {
    const band = saved[index]!;
    return (
      draft.minScore.trim() === String(band.minScore) &&
      draft.maxScore.trim() === String(band.maxScore) &&
      draft.grade.trim() === band.grade &&
      draft.remark.trim() === band.remark
    );
  });
}
