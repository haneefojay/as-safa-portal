import type { ClassComments, ClassReview as Review, CommentBank, Publication } from '@asafa/shared';
import { CalendarX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { resolveTermId, termQuery } from '../term';
import { ClassReview } from './class-review';

type Props = {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ termId?: string | string[] }>;
};

export type ReviewData = {
  review: Review;
  publication: Publication;
  comments: ClassComments;
  bank: string[];
};

const load = cache(async (classId: string, termId: string): Promise<ReviewData> => {
  const base = `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}`;
  try {
    const [review, publication, comments, bank] = await Promise.all([
      apiServer<Review>(`${base}/review`),
      apiServer<Publication>(`${base}/publication`),
      apiServer<ClassComments>(`${base}/comments`),
      apiServer<CommentBank>('/comment-bank'),
    ]);
    return { review, publication, comments, bank: bank.items };
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const termId = await resolveTermId(searchParams);
  if (!termId) return { title: 'Class results' };
  const { review } = await load((await params).classId, termId);
  return { title: `Results, ${review.className}` };
}

/** FE-4.3 and FE-4.4: one class's results for a term: what is missing, previews, publishing. */
export default async function ClassReviewPage({ params, searchParams }: Props) {
  const { classId } = await params;
  const [termId, context] = await Promise.all([resolveTermId(searchParams), getAcademicContext()]);
  if (!termId) {
    return (
      <>
        <PageHeader title="Class results" />
        <EmptyState icon={<CalendarX />} title="No term is active." />
      </>
    );
  }
  const data = await load(classId, termId);
  const query = termQuery(termId, context.activeTerm?.id ?? null);
  return (
    <ClassReview
      data={data}
      termQuery={query}
      breadcrumb={
        <Link
          href={`/admin/results${query}`}
          className="font-semibold text-brand-600 hover:underline"
        >
          Results
        </Link>
      }
    />
  );
}
