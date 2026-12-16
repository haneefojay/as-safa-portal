import type { ClassConduct, OwnTeacherProfile } from '@asafa/shared';
import { CalendarX, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ConductEditor } from '@/components/conduct/conduct-editor';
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
const loadConduct = cache(async (classId: string, termId: string): Promise<ClassConduct> => {
  try {
    return await apiServer<ClassConduct>(
      `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/conduct`,
    );
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const termId = await resolveTermId(searchParams);
  if (!termId) return { title: 'Attendance and ratings' };
  const data = await loadConduct((await params).classId, termId);
  return { title: `Attendance and ratings, ${data.className}` };
}

/**
 * The class teacher enters each student's days present and rates the affective domain from 1
 * to 10 (the school's report card template, Dec 2026). Publishing needs both for every student.
 */
export default async function TeacherConductPage({ params, searchParams }: Props) {
  const { classId } = await params;
  const termId = await resolveTermId(searchParams);
  const pastTerm = typeof (await searchParams).termId === 'string';
  const back = <TeacherBackLink classId={classId} pastTerm={pastTerm} />;
  if (!termId) {
    return (
      <>
        <PageHeader title="Attendance and ratings" context={back} />
        <EmptyState
          icon={<CalendarX />}
          title="No term is open."
          description="The school office sets the active term. Ask them if this looks wrong."
        />
      </>
    );
  }

  const [data, profile] = await Promise.all([
    loadConduct(classId, termId),
    apiServer<OwnTeacherProfile>('/me/teacher'),
  ]);
  return (
    <>
      <PageHeader
        title={`Attendance and ratings, ${data.className}`}
        description={`${data.term.name} ${data.term.sessionName}. Days present and the affective domain for each student’s report card.`}
        context={
          <TeacherBackLink classId={classId} className={data.className} pastTerm={pastTerm} />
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
          <ConductEditor data={data} />
        )}
      </div>
    </>
  );
}
