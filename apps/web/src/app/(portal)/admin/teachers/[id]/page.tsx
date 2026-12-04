import type { AcademicContext, Teacher } from '@asafa/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { TeacherProfile } from './teacher-profile';

export const metadata: Metadata = { title: 'Teacher' };

async function loadTeacher(id: string): Promise<Teacher> {
  try {
    return await apiServer<Teacher>(`/teachers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
}

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [teacher, context] = await Promise.all([
    loadTeacher(id),
    apiServer<AcademicContext>('/academic-context'),
  ]);
  return <TeacherProfile initialTeacher={teacher} sessionId={context.activeSession?.id ?? null} />;
}
