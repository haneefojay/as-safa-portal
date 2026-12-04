import { MAX_TOTAL } from '@asafa/shared';
import { cn } from '@/lib/utils';
import { type BandDraft, type Segment, bandSegments } from './bands';

const POINTS = MAX_TOTAL + 1;

function range(segment: Segment): string {
  return segment.from === segment.to ? `${segment.from}` : `${segment.from}–${segment.to}`;
}

/** What the bar shows, in words, for screen readers. */
export function describeSegments(segments: readonly Segment[]): string {
  const gaps = segments.filter((s) => s.kind === 'gap').map(range);
  const overlaps = segments.filter((s) => s.kind === 'overlap').map(range);
  if (gaps.length === 0 && overlaps.length === 0) {
    return `The grades cover 0 to ${MAX_TOTAL} with no gaps or overlaps.`;
  }
  const parts: string[] = [];
  if (gaps.length > 0) parts.push(`Not covered: ${gaps.join(', ')}.`);
  if (overlaps.length > 0) parts.push(`Covered twice: ${overlaps.join(', ')}.`);
  return parts.join(' ');
}

/**
 * FE-4.5: the grade bands drawn on a 0–100 line, so a gap (hatched amber) or an overlap (red)
 * shows at a glance. Bands alternate two brand shades so neighbours stay distinct.
 */
export function BandBar({ drafts }: { drafts: readonly BandDraft[] }) {
  const segments = bandSegments(drafts);
  const hasGap = segments.some((s) => s.kind === 'gap');
  const hasOverlap = segments.some((s) => s.kind === 'overlap');
  const bandRuns = segments.filter((s) => s.kind === 'band');

  return (
    <figure className="grid gap-1.5">
      <div
        role="img"
        aria-label={describeSegments(segments)}
        className="flex h-9 overflow-hidden rounded-md border border-line-strong"
      >
        {segments.map((segment) => {
          const width = `${((segment.to - segment.from + 1) / POINTS) * 100}%`;
          const wide = segment.to - segment.from >= 3;
          if (segment.kind === 'band') {
            return (
              <div
                key={`${segment.from}-band`}
                style={{ width }}
                className={cn(
                  'flex items-center justify-center border-r border-paper text-small font-bold text-white last:border-r-0',
                  bandRuns.indexOf(segment) % 2 === 0 ? 'bg-brand-600' : 'bg-brand-800',
                )}
                title={`${segment.grade}: ${range(segment)}`}
              >
                {wide ? segment.grade : null}
              </div>
            );
          }
          return (
            <div
              key={`${segment.from}-${segment.kind}`}
              style={{ width }}
              title={`${segment.kind === 'gap' ? 'Not covered' : 'Covered twice'}: ${range(segment)}`}
              className={cn(
                segment.kind === 'gap'
                  ? 'bg-warning-50 bg-[repeating-linear-gradient(135deg,var(--warning-600)_0_2px,transparent_2px_7px)]'
                  : 'bg-danger-600',
              )}
            />
          );
        })}
      </div>
      <figcaption className="flex justify-between text-small text-ink-600 tabular-nums">
        <span>0</span>
        {hasGap || hasOverlap ? (
          <span className="flex flex-wrap justify-center gap-x-4">
            {hasGap ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-sm border border-warning-600 bg-warning-50 bg-[repeating-linear-gradient(135deg,var(--warning-600)_0_1px,transparent_1px_4px)]"
                />
                Not covered
              </span>
            ) : null}
            {hasOverlap ? (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-3 rounded-sm bg-danger-600" />
                Covered twice
              </span>
            ) : null}
          </span>
        ) : null}
        <span>{MAX_TOTAL}</span>
      </figcaption>
    </figure>
  );
}
