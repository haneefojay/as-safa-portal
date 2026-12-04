import type { ResultsOverview as Overview } from '@asafa/shared';
import { CalendarX, ClipboardCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { ResultsOverview } from './results-overview';
import { resolveTermId } from './term';

export const metadata: Metadata = { title: 'Results' };

type Props = { searchParams: Promise<{ termId?: string | string[] }> };

/** FE-4.3: every class's score and comment progress for the term, and publishing. */
export default async function ResultsPage({ searchParams }: Props) {
  const [termId, context] = await Promise.all([resolveTermId(searchParams), getAcademicContext()]);
  if (!termId) {
    return (
      <>
        <PageHeader title="Results" icon={<ClipboardCheck />} />
        <EmptyState
          icon={<CalendarX />}
          title="No term is active."
          description="Set the active term so teachers can enter scores."
          action={
            <Button asChild>
              <Link href="/admin/academics/sessions">Go to sessions and terms</Link>
            </Button>
          }
        />
      </>
    );
  }
  const overview = await apiServer<Overview>(
    `/terms/${encodeURIComponent(termId)}/results-overview`,
  );
  return (
    <>
      <PageHeader
        title="Results"
        icon={<ClipboardCheck />}
        description={`${overview.term.name}, ${overview.term.sessionName}. Review each class, then publish it.`}
      />
      <ResultsOverview overview={overview} activeTermId={context.activeTerm?.id ?? null} />
    </>
  );
}
