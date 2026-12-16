import { Role, type Student } from '@asafa/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isApiError } from '@/lib/api-client';
import { apiServer, getCurrentUser } from '@/lib/api-server';
import { getClassOptions } from '@/lib/class-options';
import { StudentProfile } from './student-profile';

export const metadata: Metadata = { title: 'Student' };

/** A student who does not exist, or a malformed id, is a 404 (ADR-0004). */
async function loadStudent(id: string): Promise<Student> {
  try {
    return await apiServer<Student>(`/students/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
}

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [student, options, me] = await Promise.all([
    loadStudent(id),
    getClassOptions(),
    getCurrentUser(),
  ]);
  return (
    <StudentProfile
      initialStudent={student}
      options={options}
      canDelete={me?.user.role === Role.SUPER_ADMIN}
    />
  );
}
