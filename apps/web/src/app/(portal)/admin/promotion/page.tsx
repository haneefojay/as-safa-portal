import type { PromotionSummary } from '@asafa/shared';
import { ArrowUpRight, CalendarX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { apiServer } from '@/lib/api-server';
import { PromotionOverview } from './promotion-overview';
import { resolvePromotionSession, sessionQuery } from './sessions';

export const metadata: Metadata = { title: 'Promotion' };

type Props = { searchParams: Promise<{ sessionId?: string | string[] }> };

/** FE-7.1: each class's progress in recording end-of-session outcomes, then the rollover. */
export default async function PromotionPage({ searchParams }: Props) {
  const { sessions, session } = await resolvePromotionSession(searchParams);
  if (!session) {
    return (
      <>
        <PageHeader title="Promotion" icon={<ArrowUpRight />} />
        <EmptyState
          icon={<CalendarX />}
          title="There is no session yet."
          description="Promotion records each student's outcome at the end of a session."
          action={
            <Button asChild variant="secondary">
              <Link href="/admin/academics/sessions">Go to sessions and terms</Link>
            </Button>
          }
        />
      </>
    );
  }
  const summary = await apiServer<PromotionSummary>(
    `/sessions/${encodeURIComponent(session.id)}/promotion/summary`,
  );
  return (
    <>
      <PageHeader
        title="Promotion"
        icon={<ArrowUpRight />}
        description={`End of ${summary.sessionName}: record each student's outcome class by class, then apply the rollover.`}
        actions={
          summary.classes.length > 0 ? (
            <Button asChild>
              <Link href={`/admin/promotion/rollover${sessionQuery(session.id)}`}>
                Preview rollover
              </Link>
            </Button>
          ) : null
        }
      />
      <PromotionOverview summary={summary} sessions={sessions} sessionId={session.id} />
    </>
  );
}
