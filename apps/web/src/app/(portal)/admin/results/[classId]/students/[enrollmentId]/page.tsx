import type { ClassReview, ReportCard as ReportCardModel } from '@asafa/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ReportCard } from '@/components/report-card/report-card';
import { reportCardFileName } from '@/components/report-card/file-name';
import { ReportCardActions } from '@/components/report-card/report-card-actions';
import { Button } from '@/components/ui/button';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { fullName } from '@/lib/names';
import { resolveTermId, termQuery } from '../../../term';
import { ResendLinkButton } from './resend-link-button';

type Props = {
  params: Promise<{ classId: string; enrollmentId: string }>;
  searchParams: Promise<{ termId?: string | string[] }>;
};

const load = cache(async (classId: string, enrollmentId: string, termId: string) => {
  try {
    const [card, review] = await Promise.all([
      apiServer<ReportCardModel>(
        `/report-cards/${encodeURIComponent(enrollmentId)}/${encodeURIComponent(termId)}`,
      ),
      apiServer<ClassReview>(
        `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/review`,
      ),
    ]);
    // A student from another class in the URL: not this class's preview.
    if (card.class.id !== classId) notFound();
    return { card, review };
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { classId, enrollmentId } = await params;
  const termId = await resolveTermId(searchParams);
  if (!termId) notFound();
  const { card } = await load(classId, enrollmentId, termId);
  return { title: `Report card, ${card.student.otherNames} ${card.student.surname}` };
}

/**
 * FE-4.3 report card preview: the card as students and parents will see it, with a DRAFT ribbon
 * until published, and Previous/Next to page through the class in the review's order.
 * FE-5: Download PDF (BE-5.1; watermarked "DRAFT" until published) and Print.
 * FE-6.2: Resend results link, once published.
 */
export default async function ReportCardPreviewPage({ params, searchParams }: Props) {
  const { classId, enrollmentId } = await params;
  const [termId, context] = await Promise.all([resolveTermId(searchParams), getAcademicContext()]);
  if (!termId) notFound();
  const { card, review } = await load(classId, enrollmentId, termId);
  const query = termQuery(termId, context.activeTerm?.id ?? null);

  const index = review.students.findIndex((s) => s.enrollmentId === enrollmentId);
  const previous = index > 0 ? review.students[index - 1] : undefined;
  const next = index >= 0 ? review.students[index + 1] : undefined;
  const href = (id: string) => `/admin/results/${classId}/students/${id}${query}`;

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      {/* The card's own title is an h2; this names the page for screen readers. */}
      <h1 className="sr-only">
        Report card, {card.student.otherNames} {card.student.surname}
      </h1>
      <nav
        aria-label="Report cards in this class"
        data-print-hide
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <Link
          href={`/admin/results/${classId}${query}`}
          className="text-small font-semibold text-brand-600 hover:underline"
        >
          {review.className} results
        </Link>
        <div className="flex items-center gap-2">
          {previous ? (
            <Button asChild variant="secondary" size="sm">
              <Link
                href={href(previous.enrollmentId)}
                aria-label={`Previous: ${fullName(previous)}`}
              >
                <ChevronLeft aria-hidden="true" />
                Previous
              </Link>
            </Button>
          ) : null}
          {index >= 0 ? (
            <p className="text-small text-ink-600 tabular-nums">
              {index + 1} of {review.students.length}
            </p>
          ) : null}
          {next ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={href(next.enrollmentId)} aria-label={`Next: ${fullName(next)}`}>
                Next
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          ) : null}
        </div>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3" data-print-hide>
        <ReportCardActions
          pdfPath={`/report-cards/${encodeURIComponent(enrollmentId)}/${encodeURIComponent(termId)}/pdf`}
          fallbackName={reportCardFileName(card)}
        />
        {card.status === 'PUBLISHED' ? (
          <ResendLinkButton
            enrollmentId={enrollmentId}
            termId={termId}
            childName={`${card.student.otherNames} ${card.student.surname}`}
          />
        ) : null}
      </div>
      <ReportCard card={card} />
    </div>
  );
}
