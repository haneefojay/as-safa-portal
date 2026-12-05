import type { ScoreSheet } from '@asafa/shared';
import { CalendarX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { ScoreEntry } from './score-entry';

type Props = {
  params: Promise<{ classId: string; subjectId: string }>;
  searchParams: Promise<{ termId?: string | string[] }>;
};

/** The term: `?termId=` (a past term opened for corrections) or the active term. */
async function resolveTermId(searchParams: Props['searchParams']): Promise<string | null> {
  const { termId } = await searchParams;
  if (typeof termId === 'string' && termId) return termId;
  const context = await getAcademicContext();
  return context.activeTerm?.id ?? null;
}

// 404 for a class and subject the teacher is not assigned to (the API's scope check, ADR-0007).
const loadSheet = cache(
  async (classId: string, subjectId: string, termId: string): Promise<ScoreSheet> => {
    try {
      const query = new URLSearchParams({ classId, subjectId, termId });
      return await apiServer<ScoreSheet>(`/score-sheets?${query.toString()}`);
    } catch (error) {
      if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }
  },
);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { classId, subjectId } = await params;
  const termId = await resolveTermId(searchParams);
  if (!termId) return { title: 'Scores' };
  const sheet = await loadSheet(classId, subjectId, termId);
  return { title: `${sheet.subjectName}, ${sheet.className}` };
}

/** FE-4.1: a teacher enters Test 1, Test 2 and Exam for one class and subject. */
export default async function ScoreEntryPage({ params, searchParams }: Props) {
  const { classId, subjectId } = await params;
  const termId = await resolveTermId(searchParams);
  const back = (
    <Link href="/teacher" className="font-semibold text-brand-600 hover:underline">
      Home
    </Link>
  );

  if (!termId) {
    return (
      <>
        <PageHeader title="Scores" context={back} />
        <EmptyState
          icon={<CalendarX />}
          title="No term is open for scores."
          description="The school office sets the active term. Ask them if this looks wrong."
        />
      </>
    );
  }

  const sheet = await loadSheet(classId, subjectId, termId);
  return (
    <>
      <PageHeader
        title={sheet.subjectName}
        description={`${sheet.className}, ${sheet.term.name} ${sheet.term.sessionName}`}
        context={back}
      />
      <ScoreEntry sheet={sheet} />
    </>
  );
}
