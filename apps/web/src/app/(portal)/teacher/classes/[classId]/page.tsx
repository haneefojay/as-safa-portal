import type { MyAssignments, MyClassStudents, MyClassTeacher } from '@asafa/shared';
import { ClipboardList, MessageSquareText, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardLabel } from '@/components/ui/card';
import { isApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { listName } from '@/lib/names';
import {
  completionText,
  groupTeacherClasses,
  isComplete,
  studentCount,
} from '@/lib/teacher-classes';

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

const actionLink =
  'relative flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-subtle sm:px-6';

/**
 * One class the teacher works with: the class teacher's comments and attendance, the subjects
 * they teach here (each opens its score sheet), and the class list (names and Admission Numbers
 * only, without withdrawn students).
 */
export default async function TeacherClassPage({ params }: Props) {
  const { classId } = await params;
  const [data, assignments, classTeacher] = await Promise.all([
    loadClass(classId),
    apiServer<MyAssignments>('/me/assignments'),
    apiServer<MyClassTeacher>('/me/class-teacher'),
  ]);
  const mine = groupTeacherClasses(assignments.items, classTeacher.items).find(
    (item) => item.classId === classId,
  );
  const isClassTeacher = mine?.isClassTeacher ?? false;
  const subjects = mine?.subjects ?? [];
  const count = data.items.length;

  return (
    <>
      <PageHeader
        title={data.className}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{studentCount(count)} this session</span>
            {isClassTeacher ? <Badge tone="brand">Class teacher</Badge> : null}
          </span>
        }
        context={
          <Link href="/teacher/classes" className="font-semibold text-brand-600 hover:underline">
            Classes
          </Link>
        }
      />

      <div className="grid gap-6">
        {isClassTeacher ? (
          <Card>
            <div className="px-4 pt-4 sm:px-6">
              <CardLabel>Class teacher</CardLabel>
            </div>
            <ul className="divide-y divide-line">
              <li className={actionLink}>
                <Link
                  href={`/teacher/comments/${classId}`}
                  className="flex items-center gap-2 font-semibold text-ink-900 after:absolute after:inset-0"
                >
                  <MessageSquareText className="size-4 text-brand-500" aria-hidden="true" />
                  Report card comments
                </Link>
              </li>
              <li className={actionLink}>
                <Link
                  href={`/teacher/conduct/${classId}`}
                  className="flex items-center gap-2 font-semibold text-ink-900 after:absolute after:inset-0"
                >
                  <ClipboardList className="size-4 text-brand-500" aria-hidden="true" />
                  Attendance and ratings
                </Link>
              </li>
            </ul>
          </Card>
        ) : null}

        {subjects.length > 0 ? (
          <Card>
            <div className="px-4 pt-4 sm:px-6">
              <CardLabel>Your subjects</CardLabel>
            </div>
            <ul className="divide-y divide-line">
              {subjects.map((subject) => (
                <li key={subject.subjectId} className={actionLink}>
                  <Link
                    href={`/teacher/scores/${classId}/${subject.subjectId}`}
                    className="font-semibold text-ink-900 after:absolute after:inset-0"
                  >
                    {subject.subjectName}
                  </Link>
                  <span
                    className={
                      isComplete(subject.completion)
                        ? 'shrink-0 text-small font-semibold text-success-600 tabular-nums'
                        : 'shrink-0 text-small text-ink-600 tabular-nums'
                    }
                  >
                    {completionText(subject.completion) ?? studentCount(subject.studentCount)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <section aria-labelledby="class-list" className="grid gap-3">
          <h2 id="class-list" className="text-h2">
            Class list
          </h2>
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
        </section>
      </div>
    </>
  );
}
