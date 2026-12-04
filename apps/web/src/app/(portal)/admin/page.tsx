import { FileSpreadsheet, UserPlus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { getAcademicContext, getCurrentUser } from '@/lib/api-server';
import { formatDate } from '@/lib/dates';

export const metadata: Metadata = { title: 'Admin home' };

/**
 * FE-1.2. Only what an Admin acts on: the current term, and later (FE-4) the classes whose
 * results need attention. Quick actions appear once their screens exist (Import: FE-3, added;
 * announcements: FE-6, enquiries count: FE-8).
 */
export default async function AdminHomePage() {
  const [me, context] = await Promise.all([getCurrentUser(), getAcademicContext()]);
  const term = termLabel(context);
  const { activeTerm } = context;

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
          <CardContent>
            {/* Filled from `results-overview` in FE-4. */}
            <p className="text-body text-ink-600">
              Each class&rsquo;s score progress appears here once score entry opens.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
