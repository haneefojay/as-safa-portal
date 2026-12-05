import {
  countSegments,
  GSM_PART_LIMIT,
  GSM_SINGLE_LIMIT,
  isGsm7,
  replacedCharacters,
  toGsmSafe,
  UCS2_PART_LIMIT,
  UCS2_SINGLE_LIMIT,
} from '@asafa/shared';
import { cn } from '@/lib/utils';

type SmsCostPreviewProps = {
  /** The text as typed; it is made GSM-safe here exactly as the API will before sending. */
  text: string;
  /** Parents who would get it. Leave out for a template (cost per text only). */
  recipients?: number | null;
  className?: string;
};

/** Plain words for what `toGsmSafe` replaced, by what it became. */
function replacementNote(char: string): string {
  const standIn = toGsmSafe(char);
  if (char === '•') return 'Bullets were replaced with -';
  if (char === '₦') return '₦ was replaced with N';
  if (standIn === "'" || standIn === '"') return 'Curly quotes were replaced';
  if (standIn === '-') return 'Long dashes were replaced with -';
  if (standIn === '...') return '… was replaced with three dots';
  return 'Special spaces were removed';
}

/** Distinct characters that force Unicode (UCS-2) even after cleaning, e.g. emoji. */
function unicodeCharacters(safe: string): string[] {
  return [...new Set([...safe].filter((char) => !isGsm7(char)))];
}

/**
 * Design system `SmsCostPreview` (FE-6.3, also the SMS settings): characters, SMS units per text,
 * recipients and estimated units, counted with the shared `countSegments` the API charges by.
 * Says which characters were replaced to stay in the cheap GSM alphabet, and how to get back to
 * one unit. Pure: no data fetching, so it renders on the server too.
 */
export function SmsCostPreview({ text, recipients, className }: SmsCostPreviewProps) {
  const safe = toGsmSafe(text);
  const { encoding, characters, segments } = countSegments(safe);
  const unicode = encoding === 'UCS2';
  const single = unicode ? UCS2_SINGLE_LIMIT : GSM_SINGLE_LIMIT;
  const part = unicode ? UCS2_PART_LIMIT : GSM_PART_LIMIT;
  const room = segments <= 1 ? single : segments * part;
  const notes = [...new Set(replacedCharacters(text).map(replacementNote))];
  const units = recipients == null ? null : segments * recipients;
  const outside = unicode ? unicodeCharacters(safe) : [];

  return (
    <div className={cn('grid gap-2 text-small', className)}>
      <dl className="flex flex-wrap gap-x-6 gap-y-1" aria-live="polite">
        <div className="flex gap-1.5">
          <dt className="text-ink-600">Characters</dt>
          <dd className="font-semibold text-ink-900 tabular-nums">
            {characters} of {room}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-ink-600">SMS units per text</dt>
          <dd
            className={cn(
              'font-semibold tabular-nums',
              segments > 1 ? 'text-warning-600' : 'text-ink-900',
            )}
          >
            {segments}
          </dd>
        </div>
        {recipients == null ? null : (
          <>
            <div className="flex gap-1.5">
              <dt className="text-ink-600">Parents</dt>
              <dd className="font-semibold text-ink-900 tabular-nums">{recipients}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-ink-600">Estimated total</dt>
              <dd className="font-semibold text-ink-900 tabular-nums">
                about {units} {units === 1 ? 'unit' : 'units'}
              </dd>
            </div>
          </>
        )}
      </dl>

      {notes.length > 0 ? (
        <ul
          className="flex flex-wrap gap-1.5"
          aria-label="Characters replaced to keep the cost down"
        >
          {notes.map((note) => (
            <li
              key={note}
              className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-micro text-brand-800"
            >
              {note}
            </li>
          ))}
        </ul>
      ) : null}

      {unicode ? (
        <p className="text-warning-600">
          {outside.join(' ')} {outside.length === 1 ? 'is' : 'are'} not in the standard SMS
          alphabet, so each unit holds only {UCS2_SINGLE_LIMIT} characters. Remove{' '}
          {outside.length === 1 ? 'it' : 'them'} to fit {GSM_SINGLE_LIMIT}.
        </p>
      ) : segments > 1 ? (
        <p className="text-warning-600">
          Longer than one SMS unit, so each text costs {segments} units. Keep it to{' '}
          {GSM_SINGLE_LIMIT} characters to pay for one.
        </p>
      ) : null}
    </div>
  );
}
