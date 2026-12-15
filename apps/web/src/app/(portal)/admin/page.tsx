import type { ClassResultsStatus, EnquiryList, ResultsOverview } from '@asafa/shared';
import { FileSpreadsheet, UserPlus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { StatTile } from '@/components/stat-tile';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer, getAcademicContext, getCurrentUser } from '@/lib/api-server';
import { formatDate } from '@/lib/dates';

export const metadata: Metadata = { title: 'Admin home' };

const STATUS_LINES: { status: ClassResultsStatus; one: string; many: string }[] = [
  { status: 'READY', one: 'class is ready to publish', many: 'classes are ready to publish' },
  { status: 'IN_PROGRESS', one: 'class is in progress', many: 'classes are in progress' },
  { status: 'NOT_STARTED', one: 'class has not started', many: 'classes have not started' },
  { status: 'PUBLISHED', one: 'class is published', many: 'classes are published' },
];

/**
 * FE-1.2, FE-4.3. Only what an Admin acts on: the current term and the classes whose results
 * need attention. Quick actions appear once their screens exist (Import: FE-3, added;
 * announcements: FE-6; new website enquiries: FE-8, shown only when there are some to call back).
 */
export default async function AdminHomePage() {
  const [me, context, newEnquiries] = await Promise.all([
    getCurrentUser(),
    getAcademicContext(),
    countNewEnquiries(),
  ]);
  const term = termLabel(context);
  const { activeTerm } = context;
  const overview = activeTerm
    ? await apiServer<ResultsOverview>(`/terms/${activeTerm.id}/results-overview`)
    : null;
  const counts = new Map<ClassResultsStatus, number>();
  for (const item of overview?.items ?? []) {
    counts.set(item.status, (counts.get(item.status) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        title={`Welcome, ${me?.user.displayName ?? 'Admin'}`}
        description={term ?? 'No session is set yet.'}
        actions={
          <>
            <Button asChild>
              <Link href="/admin/students/new">
                <UserPlus aria-hidden="true" />
                Add student
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/admin/imports">
                <FileSpreadsheet aria-hidden="true" />
                Import from spreadsheet
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {context.activeSession && activeTerm ? (
          <Card>
            <CardHeader className="grid gap-1">
              <CardLabel>Current term</CardLabel>
              <CardDescription>Scores are entered for this term.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-h2">{activeTerm.name}</p>
              <p className="text-body text-ink-600">{context.activeSession.name} session</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-small">
                <div>
                  <dt className="text-ink-600">Starts</dt>
                  <dd className="font-semibold">
                    {activeTerm.startDate ? formatDate(activeTerm.startDate) : 'Not set'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-600">Ends</dt>
                  <dd className="font-semibold">
                    {activeTerm.endDate ? formatDate(activeTerm.endDate) : 'Not set'}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        ) : (
          <Notice tone="warning" title="No current term is set" className="lg:col-span-2">
            Teachers cannot enter scores until a session and its active term are set under Sessions
            and terms.
          </Notice>
        )}

        <Card>
          <CardHeader className="grid gap-1">
            <CardLabel>Results this term</CardLabel>
            <CardDescription>Which classes are ready to publish.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {overview && overview.items.length > 0 ? (
              <ul className="grid gap-1.5 text-body">
                {STATUS_LINES.filter(({ status }) => counts.get(status)).map(
                  ({ status, one, many }) => {
                    const count = counts.get(status) ?? 0;
                    return (
                      <li key={status}>
                        <span className="font-semibold tabular-nums">{count}</span>{' '}
                        {count === 1 ? one : many}
                      </li>
                    );
                  },
                )}
              </ul>
            ) : (
              <p className="text-body text-ink-600">
                Each class&rsquo;s score progress appears here once a term is active.
              </p>
            )}
            {overview ? (
              <Link
                href="/admin/results"
                className="text-small font-semibold text-brand-600 hover:underline"
              >
                Review results
              </Link>
            ) : null}
          </CardContent>
        </Card>

        {newEnquiries ? (
          <StatTile
            label="New enquiries from the website"
            value={newEnquiries}
            hint="Families waiting for a call back"
            href="/admin/enquiries?status=NEW"
          />
        ) : null}
      </div>
    </>
  );
}

/** Enquiries still marked New (FE-8). A failure leaves the tile out, not the whole page. */
async function countNewEnquiries(): Promise<number> {
  try {
    const list = await apiServer<EnquiryList>('/enquiries?status=NEW&pageSize=1');
    return list.total;
  } catch {
    return 0;
  }
}
