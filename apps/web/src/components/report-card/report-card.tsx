import {
  MAX_TOTAL,
  type PublicReportCard,
  type ReportCard as ReportCardModel,
  SCORE_LIMITS,
  TRAIT_MAX,
} from '@asafa/shared';
import { Crest } from '@/components/shells/crest';
import { formatDate } from '@/lib/dates';
import { formatAverage, formatPosition } from '@/lib/results';
import { cn } from '@/lib/utils';

/**
 * What the card prints. The portal's `ReportCard` and the parent page's `PublicReportCard`
 * (FE-6.1: no ids, no Admission Number, always published) both fit, so nothing is invented.
 */
export type ReportCardView = Omit<PublicReportCard, 'student' | 'subjects' | 'publishedAt'> & {
  status?: ReportCardModel['status'];
  student: PublicReportCard['student'] & { admissionNumber?: string };
  subjects: (PublicReportCard['subjects'][number] & { subjectId?: string })[];
};

type ReportCardProps = {
  card: ReportCardView;
  /** Shows a DRAFT ribbon (unpublished preview for Admins, FE-4.3). Defaults to the card's status. */
  draft?: boolean;
  /** Tighter spacing: the parent page on a phone (FE-6.1). */
  compact?: boolean;
  className?: string;
};

type Score = ReportCardView['subjects'][number]['test1'];

const dash = '—';

function score(value: Score): string {
  return value === null ? dash : String(value);
}

/** `BELLO Aisha Zainab`: surname first in capitals (design system, report card). */
export function reportCardName(student: ReportCardView['student']): string {
  return `${student.surname.toUpperCase()} ${student.otherNames}`;
}

/** One ruled line in the affective domain or attendance panel: label left, figure right. */
const ROW =
  'flex items-baseline justify-between gap-2 border-b border-line py-1.5 print:border-black/30 print:py-0.5';

/** A labelled box (affective domain, attendance, remarks): thin lines, no ink-heavy fills. */
function Panel({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn('rounded-md border border-line p-3 print:border-black/60 print:p-2', className)}
      aria-label={title}
    >
      <h3 className="text-small font-semibold text-ink-600 print:text-black">{title}</h3>
      {children}
    </section>
  );
}

function Signature({ image, label }: { image: string | null; label: string }) {
  return (
    <div className="mt-3 flex flex-col items-start print:mt-1">
      <div className="flex h-12 items-end print:h-10">
        {image ? (
          // An inline data URI frozen into the card: next/image adds nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt={`Signature: ${label}`} className="max-h-12 w-auto print:max-h-10" />
        ) : null}
      </div>
      <p className="mt-1 w-full max-w-56 border-t border-line-strong pt-1 text-micro text-ink-600 print:border-black">
        {label}
      </p>
    </div>
  );
}

/**
 * The report card, laid out to the school's template (13 Dec 2026), from the view model. A
 * server component with no client JavaScript, so it also works on the parent page without JS.
 * Values the school hides by setting arrive as null with `show.*` false and are left out. The
 * student's photo, when the school shows photos and one is on file, sits beside their details.
 * On phones the subject table becomes one compact block per subject; print is always the table.
 */
export function ReportCard({ card, draft, compact = false, className }: ReportCardProps) {
  const isDraft = draft ?? card.status === 'DRAFT';
  const { show, summary, attendance, signatures } = card;
  /** The traits sit in two ruled columns: Punctuality to Honesty, then Cooperation to Leadership. */
  const traitRows = Math.ceil(card.affective.length / 2);
  const termLine = `${card.term.name}, ${card.term.sessionName}`;
  // Print packs rows tighter so up to 16 subjects fit one A4 page with everything else.
  const cell = 'px-2 py-1.5 text-right tabular-nums print:py-0.5';

  return (
    <article
      data-report-card
      aria-label={`Report card, ${termLine}, for ${card.student.otherNames} ${card.student.surname}`}
      className={cn(
        'relative overflow-hidden rounded-lg border border-line bg-paper text-ink-900 shadow-1',
        'print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none',
        compact ? 'p-4' : 'p-4 sm:p-8',
        className,
      )}
    >
      {isDraft ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-5 -right-12 w-44 rotate-45 bg-warning-600 py-1 text-center text-micro tracking-widest text-white print:border print:border-black print:bg-white print:text-black"
          >
            DRAFT
          </div>
          <p className="sr-only">Draft: not published. Students and parents cannot see it yet.</p>
        </>
      ) : null}

      <header className="flex flex-col gap-3 border-b-2 border-brand-600 pb-4 sm:flex-row print:pb-2 sm:items-center sm:justify-between print:flex-row print:border-black">
        <div className="flex items-center gap-4">
          {card.school.logoUrl ? (
            // A small school-supplied file; next/image adds nothing for a 64 px crest.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.school.logoUrl}
              alt=""
              className="size-14 shrink-0 object-contain sm:size-16"
            />
          ) : (
            <Crest className="h-14 shrink-0 sm:h-16" />
          )}
          <div className="min-w-0">
            <p className="text-h3 font-bold sm:text-h2">{card.school.name}</p>
            {card.school.tagline ? (
              <p className="text-small text-ink-600">{card.school.tagline}</p>
            ) : null}
            {card.school.motto ? (
              <p className="text-small text-ink-600 italic">Motto: {card.school.motto}</p>
            ) : null}
            <p className="text-small text-ink-600">
              {card.school.address}
              {card.school.phone ? `. ${card.school.phone}` : ''}
            </p>
          </div>
        </div>
        <div className="sm:text-right print:text-right">
          <h2 className="text-h3 text-brand-700 print:text-black">Student’s Report Card</h2>
          <p className="text-small font-semibold">{termLine}</p>
        </div>
      </header>

      <div className="mt-4 flex items-start gap-4 print:mt-3">
        <dl
          className={cn(
            'grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-2 text-small',
            // Beside a photo the details take two rows, as on the PDF, so the photo has room.
            card.photo ? 'sm:grid-cols-4 print:grid-cols-4' : 'sm:grid-cols-6 print:grid-cols-6',
          )}
        >
          <div className="col-span-2">
            <dt className="text-ink-600">Student’s name</dt>
            <dd className="text-body font-semibold">{reportCardName(card.student)}</dd>
          </div>
          {card.student.admissionNumber ? (
            <div>
              <dt className="text-ink-600">Admission Number</dt>
              <dd className="font-semibold tabular-nums">{card.student.admissionNumber}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-ink-600">Class</dt>
            <dd className="font-semibold">{card.class.name}</dd>
          </div>
          <div>
            <dt className="text-ink-600">Session</dt>
            <dd className="font-semibold tabular-nums">{card.term.sessionName}</dd>
          </div>
          <div>
            <dt className="text-ink-600">Term</dt>
            <dd className="font-semibold">{card.term.name}</dd>
          </div>
        </dl>
        {card.photo ? (
          // An inline data URI, made when the card is shown (ADR-0023): next/image adds nothing.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.photo}
            alt={`Photo of ${card.student.otherNames} ${card.student.surname}`}
            width={72}
            height={96}
            className="h-20 w-15 shrink-0 rounded-sm border border-line object-cover sm:h-24 sm:w-18 print:h-20 print:w-15 print:border-black/60"
          />
        ) : null}
      </div>

      {/* Subject table: tablet, desktop and print. */}
      <table className="mt-5 hidden w-full border-collapse text-small sm:table print:mt-3 print:table">
        <caption className="sr-only">Subjects and scores</caption>
        <thead>
          <tr className="border-y border-line-strong bg-subtle text-ink-600 print:border-black print:bg-transparent">
            <th scope="col" className="w-8 py-2 pl-2 text-right font-semibold">
              <abbr title="Serial number" className="no-underline">
                S/N
              </abbr>
            </th>
            <th scope="col" className="px-2 py-2 text-left font-semibold">
              Subject
            </th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">
              Test 1 ({SCORE_LIMITS.test1})
            </th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">
              Test 2 ({SCORE_LIMITS.test2})
            </th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">
              Exam ({SCORE_LIMITS.exam})
            </th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">
              Total ({MAX_TOTAL})
            </th>
            {show.grade ? (
              <th scope="col" className="px-2 py-2 text-center font-semibold">
                Grade
              </th>
            ) : null}
            {show.classAverage ? (
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Class average
              </th>
            ) : null}
            {show.position ? (
              <th scope="col" className="py-2 pr-2 pl-2 text-right font-semibold">
                Position
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {card.subjects.map((subject, i) => (
            <tr
              key={subject.subjectId ?? subject.name}
              className="border-b border-line break-inside-avoid print:border-black/40"
            >
              <td className="py-1.5 pl-2 text-right text-ink-600 tabular-nums print:py-0.5">
                {i + 1}
              </td>
              <th scope="row" className="px-2 py-1.5 text-left font-semibold print:py-0.5">
                {subject.name}
              </th>
              <td className={cell}>{score(subject.test1)}</td>
              <td className={cell}>{score(subject.test2)}</td>
              <td className={cell}>{score(subject.exam)}</td>
              <td className={cn(cell, 'font-semibold')}>{subject.total ?? dash}</td>
              {show.grade ? (
                <td className="px-2 py-1.5 text-center font-semibold print:py-0.5">
                  {subject.grade ?? dash}
                </td>
              ) : null}
              {show.classAverage ? (
                <td className={cell}>
                  {subject.classAverage === null ? dash : formatAverage(subject.classAverage)}
                </td>
              ) : null}
              {show.position ? (
                <td className={cn(cell, 'pr-2')}>{formatPosition(subject.position)}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Phones: one compact block per subject, no sideways scrolling at 360 px. */}
      <ul className="mt-4 divide-y divide-line border-y border-line sm:hidden print:hidden">
        {card.subjects.map((subject) => (
          <li key={subject.subjectId ?? subject.name} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-semibold">{subject.name}</p>
              <p className="shrink-0 text-body font-bold tabular-nums">
                {subject.total ?? dash}
                {show.grade && subject.grade ? (
                  <span className="ml-2 text-ink-600">{subject.grade}</span>
                ) : null}
              </p>
            </div>
            <dl className="mt-0.5 flex flex-wrap gap-x-3 text-small text-ink-600 tabular-nums">
              <div className="flex gap-1">
                <dt>Test 1</dt>
                <dd className="font-semibold text-ink-900">{score(subject.test1)}</dd>
              </div>
              <div className="flex gap-1">
                <dt>Test 2</dt>
                <dd className="font-semibold text-ink-900">{score(subject.test2)}</dd>
              </div>
              <div className="flex gap-1">
                <dt>Exam</dt>
                <dd className="font-semibold text-ink-900">{score(subject.exam)}</dd>
              </div>
            </dl>
            {(show.classAverage && subject.classAverage !== null) ||
            (show.position && subject.position !== null) ? (
              <dl className="flex flex-wrap gap-x-3 text-small text-ink-600 tabular-nums">
                {show.classAverage && subject.classAverage !== null ? (
                  <div className="flex gap-1">
                    <dt>Class average</dt>
                    <dd className="text-ink-900">{formatAverage(subject.classAverage)}</dd>
                  </div>
                ) : null}
                {show.position && subject.position !== null ? (
                  <div className="flex gap-1">
                    <dt>Position</dt>
                    <dd className="text-ink-900">{formatPosition(subject.position)}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </li>
        ))}
      </ul>

      {show.grade && card.gradeKey.length > 0 ? (
        <p className="mt-2 text-micro text-ink-600 tabular-nums">
          <span className="font-semibold">Grades: </span>
          {card.gradeKey.map((band, i) => (
            <span key={band.grade}>
              {i > 0 ? ' · ' : null}
              <span className="whitespace-nowrap">
                {band.grade} {band.minScore}–{band.maxScore} {band.remark}
              </span>
            </span>
          ))}
        </p>
      ) : null}

      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md border border-line p-3 text-small sm:grid-cols-4 print:mt-3 print:grid-cols-4 print:p-2 print:border-black/60">
        <div>
          <dt className="text-ink-600">Total score</dt>
          <dd className="text-body font-bold tabular-nums">
            {summary.totalObtained} of {summary.totalPossible}
          </dd>
        </div>
        <div>
          <dt className="text-ink-600">Average</dt>
          <dd className="text-body font-bold tabular-nums">
            {summary.average === null ? dash : formatAverage(summary.average)}
          </dd>
        </div>
        {show.position ? (
          <div>
            <dt className="text-ink-600">Position in class</dt>
            <dd className="text-body font-bold tabular-nums">
              {summary.position === null ? 'Not ranked' : formatPosition(summary.position)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-ink-600">Number of students</dt>
          <dd className="text-body font-bold tabular-nums">{summary.outOf}</dd>
        </div>
        {summary.complete ? null : (
          <div className="col-span-2 sm:col-span-4 print:col-span-4">
            <dt className="sr-only">Subjects</dt>
            <dd className="text-ink-600">
              {summary.subjectsComplete} of {summary.subjectsOffered} subjects complete
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-4 grid gap-3 sm:grid-cols-[3fr_2fr] print:mt-3 print:grid-cols-[3fr_2fr]">
        {card.affective.length > 0 ? (
          <Panel title={`Affective domain (out of ${TRAIT_MAX})`}>
            <dl
              className="mt-1 grid grid-flow-col grid-cols-2 text-small print:mt-0.5"
              style={{ gridTemplateRows: `repeat(${traitRows}, auto)` }}
            >
              {card.affective.map((trait, index) => {
                const secondColumn = index >= traitRows;
                const lastInColumn = index === traitRows - 1 || index === card.affective.length - 1;
                return (
                  <div
                    key={trait.key}
                    className={cn(
                      ROW,
                      secondColumn ? 'border-l pl-3' : 'pr-3',
                      lastInColumn && 'border-b-0',
                    )}
                  >
                    <dt className="min-w-0">{trait.label}</dt>
                    <dd className="font-semibold tabular-nums">{trait.value ?? dash}</dd>
                  </div>
                );
              })}
            </dl>
          </Panel>
        ) : null}
        <Panel title="Attendance (days)">
          <dl className="mt-1 text-small print:mt-0.5">
            {(
              [
                ['Times school opened', attendance.opened],
                ['Times present', attendance.present],
                ['Times absent', attendance.absent],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className={cn(ROW, 'last:border-b-0')}>
                <dt>{label}</dt>
                <dd className="font-semibold tabular-nums">{value ?? dash}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:break-inside-avoid">
        <Panel title="Class teacher’s remark">
          <p className="mt-1 text-body print:text-small">{card.comments.classTeacher ?? dash}</p>
          <Signature
            image={signatures.classTeacher?.image ?? null}
            label={
              signatures.classTeacher
                ? `${signatures.classTeacher.name}, Class teacher`
                : 'Class teacher'
            }
          />
        </Panel>
        <Panel title={`${signatures.head.title}’s remark`}>
          <p className="mt-1 text-body print:text-small">{card.comments.head ?? dash}</p>
          <Signature image={signatures.head.image} label={signatures.head.title} />
        </Panel>
      </div>

      {card.term.nextTermBegins ? (
        <p
          className={cn(
            'mt-4 text-small sm:text-right print:mt-1.5 print:text-right',
            compact && 'mt-3',
          )}
        >
          <span className="font-semibold text-ink-600">Next term begins: </span>
          <span className="font-semibold">{formatDate(card.term.nextTermBegins)}</span>
        </p>
      ) : null}
    </article>
  );
}
