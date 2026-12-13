import {
  CLASS_LEVEL_LABELS,
  type MyAssignments,
  type MyClassTeacher,
  type OwnTeacherProfile,
} from '@asafa/shared';
import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { SignatureNotice } from '@/components/signature/signature-notice';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer, getCurrentUser } from '@/lib/api-server';
import { EditWindows } from './edit-windows';

export const metadata: Metadata = { title: 'Teacher home' };

function studentCount(count: number): string {
  return `${count} ${count === 1 ? 'student' : 'students'}`;
}

function completionText(completion: { entered: number; total: number } | null): string | null {
  if (!completion) return null;
  if (completion.total === 0) return 'No students';
  return `${completion.entered} of ${completion.total} complete`;
}

/**
 * FE-1.2, FE-4.1: the teacher's classes and subjects this session. Each subject opens its score
 * sheet with this term's completion; each class the teacher leads opens its comments, and
 * attendance and ratings. Past terms reopened for corrections (Q28) are listed first. A class
 * teacher without a signature is asked to add one: publishing needs it.
 */
export default async function TeacherHomePage() {
  const [me, assignments, classTeacher, profile] = await Promise.all([
    getCurrentUser(),
    apiServer<MyAssignments>('/me/assignments'),
    apiServer<MyClassTeacher>('/me/class-teacher'),
    apiServer<OwnTeacherProfile>('/me/teacher'),
  ]);
  const needsSignature = classTeacher.items.length > 0 && profile.signatureUpdatedAt === null;
  const term = termLabel({
    activeSession: assignments.session,
    activeTerm: assignments.activeTerm,
  });
  const firstName = me?.profile.kind === 'TEACHER' ? me.profile.firstName : me?.user.displayName;

  return (
    <>
      <PageHeader title={`Welcome, ${firstName ?? 'teacher'}`} description={term ?? undefined} />

      <div className="grid gap-6">
        {needsSignature ? <SignatureNotice /> : null}

        <EditWindows windows={assignments.editWindows} />

        {classTeacher.items.length > 0 ? (
          <section aria-labelledby="my-class" className="grid gap-3">
            <h2 id="my-class" className="text-h2">
              {classTeacher.items.length === 1 ? 'My class' : 'My classes'}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {classTeacher.items.map((item) => (
                <Card key={item.classId} className="relative hover:border-brand-600/40">
                  <CardHeader className="pb-4 sm:pb-5">
                    <div className="grid gap-0.5">
                      <CardTitle className="text-h2">
                        {/* The whole card is the link (stretched with after:inset-0). */}
                        <Link
                          href={`/teacher/comments/${item.classId}`}
                          className="after:absolute after:inset-0 after:rounded-[inherit]"
                        >
                          {item.className}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        Class teacher, {studentCount(item.studentCount)}. Write report card
                        comments, attendance and ratings.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <div className="relative z-10 flex flex-wrap gap-x-5 gap-y-1 px-4 pb-4 sm:px-6">
                    <Link
                      href={`/teacher/conduct/${item.classId}`}
                      className="inline-flex min-h-11 items-center text-small font-semibold text-brand-600 hover:underline pointer-fine:min-h-0"
                    >
                      Attendance and ratings
                    </Link>
                    <Link
                      href={`/teacher/classes/${item.classId}`}
                      className="inline-flex min-h-11 items-center text-small font-semibold text-brand-600 hover:underline pointer-fine:min-h-0"
                    >
                      See the class list
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="my-subjects" className="grid gap-3">
          <h2 id="my-subjects" className="text-h2">
            My classes and subjects
          </h2>
          {assignments.items.length === 0 ? (
            <EmptyState
              icon={<BookOpen />}
              title="You have no classes this session yet."
              description="The school office assigns teachers to classes and subjects. Ask them if this looks wrong."
            />
          ) : (
            <Card>
              <ul className="divide-y divide-line">
                {assignments.items.map((item) => (
                  <li
                    key={item.id}
                    className="relative flex items-center justify-between gap-3 px-4 py-3 hover:bg-subtle sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-900">
                        <Link
                          href={`/teacher/scores/${item.classId}/${item.subjectId}`}
                          className="after:absolute after:inset-0"
                        >
                          {item.subjectName}
                        </Link>
                      </p>
                      <p className="text-small text-ink-600">
                        {item.className}, {CLASS_LEVEL_LABELS[item.classLevel]}
                      </p>
                    </div>
                    <p
                      className={
                        item.completion &&
                        item.completion.total > 0 &&
                        item.completion.entered === item.completion.total
                          ? 'shrink-0 text-small font-semibold text-success-600 tabular-nums'
                          : 'shrink-0 text-small text-ink-600 tabular-nums'
                      }
                    >
                      {completionText(item.completion) ?? studentCount(item.studentCount)}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </>
  );
}
