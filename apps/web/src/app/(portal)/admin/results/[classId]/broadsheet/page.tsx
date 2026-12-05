import type { Broadsheet, BroadsheetDetail, GradeBandList } from '@asafa/shared';
import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { formatAverage } from '@/lib/results';
import { cn } from '@/lib/utils';
import { resolveTermId } from '../../term';
import { type BroadsheetSort, failBand, parseDetail, parseSort } from './broadsheet';
import { BroadsheetTable } from './broadsheet-table';
import { ExportButtons } from './export-buttons';

type SearchParams = {
  termId?: string | string[];
  detail?: string | string[];
  sort?: string | string[];
};

type Props = {
  params: Promise<{ classId: string }>;
  searchParams: Promise<SearchParams>;
};

const load = cache(async (classId: string, termId: string, detail: BroadsheetDetail) => {
  try {
    const [broadsheet, bands] = await Promise.all([
      apiServer<Broadsheet>(
        `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/broadsheet?detail=${detail}`,
      ),
      apiServer<GradeBandList>('/grade-bands'),
    ]);
    const levelBands = bands.items.find((set) => set.level === broadsheet.class.level)?.bands ?? [];
    return { broadsheet, fail: failBand(levelBands) };
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { classId } = await params;
  const [termId, query] = await Promise.all([resolveTermId(searchParams), searchParams]);
  if (!termId) notFound();
  const { broadsheet } = await load(classId, termId, parseDetail(query.detail));
  return { title: `Broadsheet, ${broadsheet.class.name}` };
}

/** Segmented control made of links: works without JavaScript and survives a reload. */
function SegmentedLinks({
  label,
  options,
}: {
  label: string;
  options: { label: string; href: string; current: boolean }[];
}) {
  const labelId = `segment-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-small font-semibold text-ink-600" id={labelId}>
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-subtle p-1 ring-1 ring-line ring-inset"
      >
        {options.map((option) => (
          <Link
            key={option.label}
            href={option.href}
            replace
            scroll={false}
            aria-current={option.current ? 'true' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center rounded-md px-3.5 text-small font-semibold text-ink-600 hover:text-ink-900 pointer-fine:min-h-9',
              option.current && 'bg-paper text-brand-700 shadow-1',
            )}
          >
            {option.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * FE-5.4 class broadsheet (Admins only, Q11): every student's subject totals, total, average and
 * position, with the class average, highest and lowest per subject. Detail and sort are URL
 * parameters, so the page stays a server component; exports come from the API (BE-5.3).
 */
export default async function BroadsheetPage({ params, searchParams }: Props) {
  const { classId } = await params;
  const [termId, query, context] = await Promise.all([
    resolveTermId(searchParams),
    searchParams,
    getAcademicContext(),
  ]);
  if (!termId) notFound();
  const detail = parseDetail(query.detail);
  const sort = parseSort(query.sort);
  const { broadsheet, fail } = await load(classId, termId, detail);
  const { summary } = broadsheet;

  const href = (next: { detail?: BroadsheetDetail; sort?: BroadsheetSort }) => {
    const search = new URLSearchParams();
    if (termId !== context.activeTerm?.id) search.set('termId', termId);
    const d = next.detail ?? detail;
    const s = next.sort ?? sort;
    if (d !== 'totals') search.set('detail', d);
    if (s !== 'position') search.set('sort', s);
    const qs = search.toString();
    return `/admin/results/${classId}/broadsheet${qs ? `?${qs}` : ''}`;
  };
  const termSearch =
    termId === context.activeTerm?.id ? '' : `?termId=${encodeURIComponent(termId)}`;
  const term = `${broadsheet.term.name}, ${broadsheet.term.sessionName}`;
  const empty = broadsheet.students.length === 0 || broadsheet.subjects.length === 0;

  return (
    <>
      <PageHeader
        title={`${broadsheet.class.name} broadsheet`}
        description={term}
        context={
          <Link
            href={`/admin/results/${classId}${termSearch}`}
            className="font-semibold text-brand-600 hover:underline"
          >
            {broadsheet.class.name} results
          </Link>
        }
        actions={
          empty ? null : (
            <ExportButtons
              classId={classId}
              termId={termId}
              detail={detail}
              baseName={`${broadsheet.class.name} broadsheet, ${broadsheet.term.name} ${broadsheet.term.sessionName.replace('/', '-')}`}
            />
          )
        }
      />

      {empty ? (
        <EmptyState
          icon={<Users />}
          title={
            broadsheet.students.length === 0
              ? `No students in ${broadsheet.class.name} for ${broadsheet.term.sessionName}.`
              : `${broadsheet.class.name} has no subjects for ${broadsheet.term.sessionName}.`
          }
          description="The broadsheet fills in once the class has students, subjects and scores."
        />
      ) : (
        <div className="grid gap-4">
          <Notice
            tone="info"
            title="The broadsheet is easier to read on a larger screen."
            className="md:hidden"
          >
            Download it as Excel or PDF above, or scroll the table sideways.
          </Notice>

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <SegmentedLinks
                label="Show"
                options={[
                  {
                    label: 'Totals',
                    href: href({ detail: 'totals' }),
                    current: detail === 'totals',
                  },
                  {
                    label: 'Test 1, Test 2, Exam',
                    href: href({ detail: 'components' }),
                    current: detail === 'components',
                  },
                ]}
              />
              <SegmentedLinks
                label="Sort by"
                options={[
                  {
                    label: 'Position',
                    href: href({ sort: 'position' }),
                    current: sort === 'position',
                  },
                  { label: 'Name', href: href({ sort: 'name' }), current: sort === 'name' },
                ]}
              />
            </div>
            <StatusBadge status={broadsheet.published ? 'PUBLISHED' : 'DRAFT'} />
          </div>

          <p className="text-small text-ink-600">
            <span className="tabular-nums">
              {summary.students} students, {summary.ranked} ranked
            </span>
            {summary.classAverage !== null ? (
              <>
                {' · '}Class average{' '}
                <span className="font-semibold text-ink-900 tabular-nums">
                  {formatAverage(summary.classAverage)}
                </span>
              </>
            ) : null}
            {fail ? (
              <>
                {' · '}
                <span className="rounded-sm bg-danger-50 px-1 font-semibold text-danger-700">
                  Tinted
                </span>{' '}
                totals are in the {fail.grade} band ({fail.minScore}–{fail.maxScore}).
              </>
            ) : null}
            {summary.ranked < summary.students
              ? ' Students with a subject not yet complete have no position.'
              : ''}
          </p>

          <BroadsheetTable broadsheet={broadsheet} sort={sort} fail={fail} />
        </div>
      )}
    </>
  );
}
