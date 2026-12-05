import {
  type PublicReportCard,
  type ReportCard as ReportCardModel,
  SCORE_LIMITS,
  MAX_TOTAL,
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
  /** Tighter spacing and no grade key: the parent page on a phone (FE-6.1). */
  compact?: boolean;
  className?: string;
};

type Score = ReportCardView['subjects'][number]['test1'];

function score(value: Score): string {
  return value === null ? '—' : String(value);
}

/** `BELLO Aisha Zainab`: surname first in capitals (design system, report card). */
export function reportCardName(student: ReportCardView['student']): string {
  return `${student.surname.toUpperCase()} ${student.otherNames}`;
}

/**
 * FE-5.1 report card (design system "Report card"), from the BE-4.4 view model. A server
 * component with no client JavaScript, so it also works on the parent page without JS.
 * Values the school hides by setting arrive as null with `show.*` false and are left out.
 * On phones the subject table becomes one compact block per subject; print is always A4 table.
 */
export function ReportCard({ card, draft, compact = false, className }: ReportCardProps) {
  const isDraft = draft ?? card.status === 'DRAFT';
  const { show, summary } = card;
  const title = `Report Card: ${card.term.name}, ${card.term.sessionName}`;

  return (
    <article
      data-report-card
      aria-label={`${title} for ${card.student.otherNames} ${card.student.surname}`}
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

      <header className="flex items-center gap-4 border-b-2 border-brand-600 pb-4 print:border-black">
        {card.school.logoUrl ? (
          // A small school-supplied file; next/image adds nothing for a 64 px crest.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.school.logoUrl}
            alt=""
            className="size-14 shrink-0 object-contain sm:size-16"
          />
        ) : (
          <Crest className="h-14 sm:h-16" />
        )}
        <div className="min-w-0">
          <p className="text-h2 font-bold sm:text-h1">{card.school.name}</p>
          {card.school.motto ? (
            <p className="text-small text-ink-600 italic">{card.school.motto}</p>
          ) : null}
          <p className="text-small text-ink-600">
            {card.school.address}
            {card.school.phone ? `. ${card.school.phone}` : ''}
          </p>
        </div>
      </header>

      <h2 className="mt-4 text-h3 sm:text-h2">{title}</h2>

      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-small sm:grid-cols-4">
        <div className="col-span-2">
          <dt className="text-ink-600">Name</dt>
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
      </dl>

      {/* Subject table: tablet, desktop and print. */}
      <table className="mt-5 hidden w-full border-collapse text-small sm:table print:table">
        <caption className="sr-only">Subjects and scores</caption>
        <thead>
          <tr className="border-y border-line-strong text-left text-ink-600 print:border-black">
            <th scope="col" className="py-2 pr-2 font-semibold">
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
              <>
                <th scope="col" className="px-2 py-2 text-center font-semibold">
                  Grade
                </th>
                <th scope="col" className="py-2 pl-2 font-semibold">
                  Remark
                </th>
              </>
            ) : null}
            {show.classAverage ? (
              <th scope="col" className="py-2 pl-2 text-right font-semibold">
                Class average
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {card.subjects.map((subject) => (
            <tr
              key={subject.subjectId ?? subject.name}
              className="border-b border-line print:border-black/40"
            >
              <th scope="row" className="py-2 pr-2 text-left font-semibold">
                {subject.name}
              </th>
              <td className="px-2 py-2 text-right tabular-nums">{score(subject.test1)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{score(subject.test2)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{score(subject.exam)}</td>
              <td className="px-2 py-2 text-right font-semibold tabular-nums">
                {subject.total ?? '—'}
              </td>
              {show.grade ? (
                <>
                  <td className="px-2 py-2 text-center font-semibold">{subject.grade ?? '—'}</td>
                  <td className="py-2 pl-2">{subject.remark ?? '—'}</td>
                </>
              ) : null}
              {show.classAverage ? (
                <td className="py-2 pl-2 text-right tabular-nums">
                  {subject.classAverage === null ? '—' : formatAverage(subject.classAverage)}
                </td>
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
                {subject.total ?? '—'}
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
              {show.grade && subject.remark ? (
                <div className="flex gap-1">
                  <dt className="sr-only">Remark</dt>
                  <dd>{subject.remark}</dd>
                </div>
              ) : null}
            </dl>
          </li>
        ))}
      </ul>

      <dl className="mt-5 grid grid-cols-2 gap-3 rounded-md bg-subtle p-3 text-small sm:grid-cols-4 print:bg-transparent print:p-0">
        <div>
          <dt className="text-ink-600">Total</dt>
          <dd className="text-body font-bold tabular-nums">
            {summary.totalObtained} of {summary.totalPossible}
          </dd>
        </div>
        <div>
          <dt className="text-ink-600">Average</dt>
          <dd className="text-body font-bold tabular-nums">
            {summary.average === null ? '—' : formatAverage(summary.average)}
          </dd>
        </div>
        {show.position ? (
          <div>
            <dt className="text-ink-600">Position</dt>
            <dd className="text-body font-bold tabular-nums">
              {summary.position === null
                ? 'Not ranked'
                : formatPosition(summary.position, summary.outOf)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-ink-600">Subjects</dt>
          <dd className="text-body font-bold tabular-nums">
            {summary.complete
              ? summary.subjectsOffered
              : `${summary.subjectsComplete} of ${summary.subjectsOffered} complete`}
          </dd>
        </div>
      </dl>

      <section className="mt-5 grid gap-3 text-small">
        <div>
          <h3 className="font-semibold text-ink-600">Class teacher’s comment</h3>
          <p className="mt-0.5 text-body">{card.comments.classTeacher ?? '—'}</p>
        </div>
        {show.principalComment ? (
          <div>
            <h3 className="font-semibold text-ink-600">Principal’s comment</h3>
            <p className="mt-0.5 text-body">{card.comments.principal ?? '—'}</p>
          </div>
        ) : null}
        {card.term.nextTermBegins ? (
          <p>
            <span className="font-semibold text-ink-600">Next term begins: </span>
            <span className="font-semibold">{formatDate(card.term.nextTermBegins)}</span>
          </p>
        ) : null}
      </section>

      {show.grade && !compact && card.gradeKey.length > 0 ? (
        <section className="mt-5 border-t border-line pt-3 print:border-black/40">
          <h3 className="text-small font-semibold text-ink-600">Grade key</h3>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-small tabular-nums">
            {card.gradeKey.map((band) => (
              <li key={band.grade}>
                <span className="font-semibold">{band.grade}</span> {band.minScore}–{band.maxScore}{' '}
                {band.remark}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
