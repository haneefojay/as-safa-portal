import { MAX_TOTAL } from './scoring.js';

/**
 * Grade bands (ADR-0010, Q8). One set per class level, Admin-editable. Whole-number totals,
 * so bands are inclusive integer ranges that must cover 0 to 100 with no gaps or overlaps.
 */
export interface GradeBand {
  minScore: number;
  maxScore: number;
  grade: string;
  remark: string;
}

/** The school's scale from its report card template (Q8, 13 Dec 2026); the default for every level. */
export const DEFAULT_GRADE_BANDS: readonly GradeBand[] = [
  { minScore: 80, maxScore: 100, grade: 'A', remark: 'Excellent' },
  { minScore: 70, maxScore: 79, grade: 'B', remark: 'Very Good' },
  { minScore: 60, maxScore: 69, grade: 'C', remark: 'Good' },
  { minScore: 50, maxScore: 59, grade: 'D', remark: 'Fair' },
  { minScore: 40, maxScore: 49, grade: 'E', remark: 'Pass' },
  { minScore: 0, maxScore: 39, grade: 'F', remark: 'Fail' },
];

/** Grade and remark for a total. `null` when no band covers it (bands not set up). */
export function gradeFor(
  total: number,
  bands: readonly GradeBand[],
): { grade: string; remark: string } | null {
  const band = bands.find((b) => total >= b.minScore && total <= b.maxScore);
  return band ? { grade: band.grade, remark: band.remark } : null;
}

export interface BandProblem {
  /** Index in the submitted list, or null for a problem with the set as a whole. */
  index: number | null;
  message: string;
}

/**
 * Problems with a set of bands: each band in range with min ≤ max, unique grade letters,
 * and together they cover 0–100 exactly once (no gaps, no overlaps). Empty list = valid.
 */
export function validateBands(bands: readonly GradeBand[]): BandProblem[] {
  const problems: BandProblem[] = [];
  if (bands.length === 0) return [{ index: null, message: 'Add at least one grade band.' }];

  const seen = new Map<string, number>();
  bands.forEach((band, index) => {
    if (!Number.isInteger(band.minScore) || !Number.isInteger(band.maxScore)) {
      problems.push({ index, message: 'Scores must be whole numbers.' });
    } else if (band.minScore < 0 || band.maxScore > MAX_TOTAL) {
      problems.push({ index, message: `Scores must be between 0 and ${MAX_TOTAL}.` });
    } else if (band.minScore > band.maxScore) {
      problems.push({ index, message: 'The lowest score is above the highest score.' });
    }
    const key = band.grade.trim().toUpperCase();
    if (seen.has(key)) problems.push({ index, message: `Grade ${band.grade} is used twice.` });
    seen.set(key, index);
  });
  if (problems.length > 0) return problems;

  const sorted = bands
    .map((band, index) => ({ band, index }))
    .sort((a, b) => a.band.minScore - b.band.minScore);
  let expected = 0;
  for (const { band, index } of sorted) {
    if (band.minScore > expected) {
      problems.push({
        index: null,
        message: `No grade covers ${expected}${band.minScore - 1 > expected ? `–${band.minScore - 1}` : ''}.`,
      });
    } else if (band.minScore < expected) {
      problems.push({ index, message: `Grade ${band.grade} overlaps another band.` });
    }
    expected = Math.max(expected, band.maxScore + 1);
  }
  if (expected <= MAX_TOTAL) {
    problems.push({
      index: null,
      message: `No grade covers ${expected}${MAX_TOTAL > expected ? `–${MAX_TOTAL}` : ''}.`,
    });
  }
  return problems;
}
