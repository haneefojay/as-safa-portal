import type { ReportCard as ReportCardModel } from '@asafa/shared';
import { CalendarClock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { ReportCard } from '@/components/report-card/report-card';
import { reportCardFileName } from '@/components/report-card/file-name';
import { ReportCardActions } from '@/components/report-card/report-card-actions';
import { Button } from '@/components/ui/button';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';

type Props = { params: Promise<{ termId: string }> };

/** The published card, or null when there is none for this term (404, or a malformed id: 400). */
const load = cache(async (termId: string): Promise<ReportCardModel | null> => {
  try {
    return await apiServer<ReportCardModel>(`/me/results/${encodeURIComponent(termId)}`);
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const card = await load((await params).termId);
  return { title: card ? `${card.term.name} report card` : 'Results not published' };
}

/**
 * FE-5.2: one published report card, with Download PDF and Print. A term that is not published
 * (or any other id typed into the URL) shows a friendly empty state, never someone else's card:
 * the API only ever returns the logged-in student's own published results.
 */
export default async function StudentReportCardPage({ params }: Props) {
  const { termId } = await params;
  const card = await load(termId);
  const back = (
    <Link
      href="/student/results"
      data-print-hide
      className="text-small font-semibold text-brand-600 hover:underline"
    >
      All my results
    </Link>
  );

  if (!card) {
    // Students can only read the active term's name; other terms get the general wording.
    const { activeTerm } = await getAcademicContext();
    const title =
      activeTerm?.id === termId
        ? `Your ${activeTerm.name} results are not published yet.`
        : 'These results are not published yet.';
    return (
      <div className="mx-auto grid max-w-4xl gap-4">
        <EmptyState
          icon={<CalendarClock />}
          title={title}
          description="The school publishes each class’s results when they are ready. Check again later."
          action={
            <Button asChild variant="secondary">
              <Link href="/student/results">See published results</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      {/* The card's own title is an h2; this names the page for screen readers. */}
      <h1 className="sr-only">
        {card.term.name} report card, {card.term.sessionName}
      </h1>
      <div className="flex flex-wrap items-center justify-between gap-3" data-print-hide>
        {back}
        <ReportCardActions
          pdfPath={`/me/results/${encodeURIComponent(termId)}/pdf`}
          fallbackName={reportCardFileName(card)}
        />
      </div>
      <ReportCard card={card} />
    </div>
  );
}
