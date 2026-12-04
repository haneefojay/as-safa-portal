import type { MyClassStudents } from '@asafa/shared';
import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { isApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { listName } from '@/lib/names';

type Props = { params: Promise<{ classId: string }> };

// 404 for a class the teacher neither teaches nor is class teacher of (the API's scope check).
const loadClass = cache(async (classId: string): Promise<MyClassStudents> => {
  try {
    return await apiServer<MyClassStudents>(`/me/classes/${encodeURIComponent(classId)}/students`);
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadClass((await params).classId);
  return { title: data.className };
}

/** FE-2.5: a read-only list of a class the teacher teaches: names and Admission Numbers only. */
export default async function TeacherClassPage({ params }: Props) {
  const data = await loadClass((await params).classId);
  const count = data.items.length;

  return (
    <>
      <PageHeader
        title={data.className}
        description={`${count} ${count === 1 ? 'student' : 'students'} this session`}
        context={
          <Link href="/teacher" className="font-semibold text-brand-600 hover:underline">
            Home
          </Link>
        }
      />
      {count === 0 ? (
        <EmptyState
          icon={<Users />}
          title={`No students in ${data.className} yet.`}
          description="The school office adds students to classes."
        />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-body">
            <caption className="sr-only">Students in {data.className}</caption>
            <thead className="bg-subtle text-left text-small text-ink-600">
              <tr>
                <th scope="col" className="w-12 px-4 py-2.5 text-right font-semibold sm:px-5">
                  <span className="sr-only">Number</span>
                </th>
                <th scope="col" className="px-2 py-2.5 font-semibold">
                  Name
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold sm:px-5">
                  Admission Number
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((student, index) => (
                <tr key={student.studentId}>
                  <td className="px-4 py-2.5 text-right text-small text-ink-600 tabular-nums sm:px-5">
                    {index + 1}
                  </td>
                  <th scope="row" className="px-2 py-2.5 text-left font-semibold text-ink-900">
                    {listName(student)}
                  </th>
                  <td className="px-4 py-2.5 text-ink-600 tabular-nums sm:px-5">
                    {student.admissionNumber}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
