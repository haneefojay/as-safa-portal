import type { ClassComments, CommentBank } from '@asafa/shared';
import { CalendarX, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CommentsEditor } from '@/components/comments/comments-editor';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';

type Props = {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ termId?: string | string[] }>;
};

async function resolveTermId(searchParams: Props['searchParams']): Promise<string | null> {
  const { termId } = await searchParams;
  if (typeof termId === 'string' && termId) return termId;
  return (await getAcademicContext()).activeTerm?.id ?? null;
}

// 404 unless the teacher is this class's class teacher (the API's scope check, ADR-0007).
const loadComments = cache(async (classId: string, termId: string): Promise<ClassComments> => {
  try {
    return await apiServer<ClassComments>(
      `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/comments`,
    );
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const termId = await resolveTermId(searchParams);
  if (!termId) return { title: 'Comments' };
  const data = await loadComments((await params).classId, termId);
  return { title: `Comments, ${data.className}` };
}

/** FE-4.2: the class teacher writes one report card comment per student. */
export default async function TeacherCommentsPage({ params, searchParams }: Props) {
  const { classId } = await params;
  const termId = await resolveTermId(searchParams);
  const back = (
    <Link href="/teacher" className="font-semibold text-brand-600 hover:underline">
      Home
    </Link>
  );
  if (!termId) {
    return (
      <>
        <PageHeader title="Comments" context={back} />
        <EmptyState
          icon={<CalendarX />}
          title="No term is open for comments."
          description="The school office sets the active term. Ask them if this looks wrong."
        />
      </>
    );
  }

  const [data, bank] = await Promise.all([
    loadComments(classId, termId),
    apiServer<CommentBank>('/comment-bank'),
  ]);
  return (
    <>
      <PageHeader
        title={`Comments, ${data.className}`}
        description={`${data.term.name} ${data.term.sessionName}. One comment per student for the report card.`}
        context={back}
      />
      {data.rows.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={`No students in ${data.className} yet.`}
          description="The school office adds students to classes."
        />
      ) : (
        <CommentsEditor data={data} kind="classTeacher" bank={bank.items} />
      )}
    </>
  );
}
