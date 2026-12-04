import { CLASS_LEVEL_LABELS, type MyAssignments, type MyClassTeacher } from '@asafa/shared';
import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer, getCurrentUser } from '@/lib/api-server';

export const metadata: Metadata = { title: 'Teacher home' };

function studentCount(count: number): string {
  return `${count} ${count === 1 ? 'student' : 'students'}`;
}

/** FE-1.2: the teacher's classes and subjects this session. Score completion arrives in FE-4. */
export default async function TeacherHomePage() {
  const [me, assignments, classTeacher] = await Promise.all([
    getCurrentUser(),
    apiServer<MyAssignments>('/me/assignments'),
    apiServer<MyClassTeacher>('/me/class-teacher'),
  ]);
  const term = termLabel({
    activeSession: assignments.session,
    activeTerm: assignments.activeTerm,
  });
  const firstName = me?.profile.kind === 'TEACHER' ? me.profile.firstName : me?.user.displayName;

  return (
    <>
      <PageHeader title={`Welcome, ${firstName ?? 'teacher'}`} description={term ?? undefined} />

      <div className="grid gap-6">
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
                          href={`/teacher/classes/${item.classId}`}
                          className="after:absolute after:inset-0 after:rounded-[inherit]"
                        >
                          {item.className}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        Class teacher, {studentCount(item.studentCount)}
                      </CardDescription>
                    </div>
                  </CardHeader>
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
                          href={`/teacher/classes/${item.classId}`}
                          className="after:absolute after:inset-0"
                        >
                          {item.subjectName}
                        </Link>
                      </p>
                      <p className="text-small text-ink-600">
                        {item.className}, {CLASS_LEVEL_LABELS[item.classLevel]}
                      </p>
                    </div>
                    <p className="shrink-0 text-small text-ink-600 tabular-nums">
                      {studentCount(item.studentCount)}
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
