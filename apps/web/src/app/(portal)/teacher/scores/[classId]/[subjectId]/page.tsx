import type { ScoreSheet } from '@asafa/shared';
import { CalendarX } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { HowItWorks } from '@/components/how-it-works';
import { PageHeader } from '@/components/page-header';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { ScoreEntry } from './score-entry';
import { TeacherBackLink } from '../../../back-link';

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
  const pastTerm = typeof (await searchParams).termId === 'string';
  const back = <TeacherBackLink classId={classId} pastTerm={pastTerm} />;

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
        context={
          <TeacherBackLink classId={classId} className={sheet.className} pastTerm={pastTerm} />
        }
      />
      <HowItWorks className="mb-4" title="How score entry works">
        <ul>
          <li>
            Test 1 and Test 2 are out of 20, the exam out of 60. A score outside that is marked and
            not saved.
          </li>
          <li>
            Scores <strong>save by themselves</strong> as you type. “Saved” and the time show when
            they have reached the school. If your connection drops, they stay on this phone and are
            sent when it comes back.
          </li>
          <li>
            A student who missed a test or the exam: press <strong>ABS</strong> on a phone, or type{' '}
            <strong>a</strong> on a computer.
          </li>
          <li>
            Press Enter to move to the next box. On a phone you see one student at a time; after the
            exam, Enter goes to the next student.
          </li>
          <li>“Show incomplete only” hides students whose three scores are all in.</li>
          <li>
            Once results are published, scores are read only. Ask an Admin if one needs correcting.
          </li>
        </ul>
      </HowItWorks>
      <ScoreEntry sheet={sheet} />
    </>
  );
}
