import type { ClassComments, CommentBank, OwnTeacherProfile } from '@asafa/shared';
import { CalendarX, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CommentsEditor } from '@/components/comments/comments-editor';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { SignatureNotice } from '@/components/signature/signature-notice';
import { isApiError } from '@/lib/api-client';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { TeacherBackLink } from '../../back-link';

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
  const pastTerm = typeof (await searchParams).termId === 'string';
  const back = <TeacherBackLink classId={classId} pastTerm={pastTerm} />;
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

  const { termId: requested } = await searchParams;
  const termQuery = typeof requested === 'string' && requested ? `?termId=${requested}` : '';
  const [data, bank, profile] = await Promise.all([
    loadComments(classId, termId),
    apiServer<CommentBank>('/comment-bank'),
    apiServer<OwnTeacherProfile>('/me/teacher'),
  ]);
  return (
    <>
      <PageHeader
        title={`Comments, ${data.className}`}
        description={`${data.term.name} ${data.term.sessionName}. One comment per student for the report card.`}
        context={
          <TeacherBackLink classId={classId} className={data.className} pastTerm={pastTerm} />
        }
        actions={
          <Link
            href={`/teacher/conduct/${data.classId}${termQuery}`}
            className="inline-flex min-h-11 items-center font-semibold text-brand-600 hover:underline"
          >
            Attendance and ratings
          </Link>
        }
      />
      <div className="grid gap-4">
        {profile.signatureUpdatedAt === null ? <SignatureNotice /> : null}
        {data.rows.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={`No students in ${data.className} yet.`}
            description="The school office adds students to classes."
          />
        ) : (
          <CommentsEditor data={data} kind="classTeacher" bank={bank.items} />
        )}
      </div>
    </>
  );
}
