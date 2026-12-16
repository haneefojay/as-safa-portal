import type { MyAssignments, MyClassTeacher, OwnTeacherProfile } from '@asafa/shared';
import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { SignatureNotice } from '@/components/signature/signature-notice';
import { Card } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer, getCurrentUser } from '@/lib/api-server';
import { completionText, isComplete } from '@/lib/teacher-classes';
import { EditWindows } from './edit-windows';

export const metadata: Metadata = { title: 'Teacher home' };

/**
 * FE-1.2, FE-4.1: what the teacher still has to do. Past terms reopened for corrections (Q28),
 * then this term's score sheets that are not complete. Classes, comments and class lists are on
 * the Classes tab. A class teacher without a signature is asked to add one: publishing needs it.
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
  const hasClasses = assignments.items.length > 0 || classTeacher.items.length > 0;
  const toDo = assignments.items.filter(
    (item) => item.completion !== null && item.completion.total > 0 && !isComplete(item.completion),
  );

  return (
    <>
      <PageHeader title={`Welcome, ${firstName ?? 'teacher'}`} description={term ?? undefined} />

      <div className="grid gap-6">
        {needsSignature ? <SignatureNotice /> : null}

        <EditWindows windows={assignments.editWindows} />

        {hasClasses ? (
          <section aria-labelledby="to-do" className="grid gap-3">
            <h2 id="to-do" className="text-h2">
              Score sheets still to do
            </h2>
            {toDo.length > 0 ? (
              <Card>
                <ul className="divide-y divide-line">
                  {toDo.map((item) => (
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
                        <p className="text-small text-ink-600">{item.className}</p>
                      </div>
                      <p className="shrink-0 text-small text-ink-600 tabular-nums">
                        {completionText(item.completion)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : (
              <Notice
                tone={assignments.activeTerm && assignments.items.length > 0 ? 'success' : 'info'}
                title={
                  !assignments.activeTerm
                    ? 'No term is open for scores yet.'
                    : assignments.items.length > 0
                      ? 'Every score sheet for this term is complete.'
                      : 'You have no score sheets this session.'
                }
                action={
                  <Link
                    href="/teacher/classes"
                    className="font-semibold text-brand-600 hover:underline"
                  >
                    Go to your classes
                  </Link>
                }
              >
                Comments, attendance and class lists are on each class page.
              </Notice>
            )}
          </section>
        ) : (
          <EmptyState
            icon={<BookOpen />}
            title="You have no classes this session yet."
            description="The school office assigns teachers to classes and subjects. Ask them if this looks wrong."
          />
        )}
      </div>
    </>
  );
}
