import { CLASS_LEVEL_LABELS, type MyAssignments, type MyClassTeacher } from '@asafa/shared';
import { School } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiServer } from '@/lib/api-server';
import {
  completionText,
  groupTeacherClasses,
  isComplete,
  studentCount,
} from '@/lib/teacher-classes';

export const metadata: Metadata = { title: 'Classes' };

/**
 * Every class the teacher works with this session, one card each: classes they lead (class
 * teacher) first, then classes where they teach a subject. A card opens the class page.
 */
export default async function TeacherClassesPage() {
  const [assignments, classTeacher] = await Promise.all([
    apiServer<MyAssignments>('/me/assignments'),
    apiServer<MyClassTeacher>('/me/class-teacher'),
  ]);
  const classes = groupTeacherClasses(assignments.items, classTeacher.items);

  return (
    <>
      <PageHeader
        title="Classes"
        description={
          assignments.session ? `Your classes for ${assignments.session.name}` : undefined
        }
      />
      {classes.length === 0 ? (
        <EmptyState
          icon={<School />}
          title="You have no classes this session yet."
          description="The school office assigns teachers to classes and subjects. Ask them if this looks wrong."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {classes.map((item) => (
            <li key={item.classId}>
              <Card className="relative h-full hover:border-brand-600/40">
                <CardHeader className="gap-2 pb-4 sm:pb-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-h2">
                      {/* The whole card is the link (stretched with after:inset-0). */}
                      <Link
                        href={`/teacher/classes/${item.classId}`}
                        className="after:absolute after:inset-0 after:rounded-[inherit]"
                      >
                        {item.className}
                      </Link>
                    </CardTitle>
                    {item.isClassTeacher ? <Badge tone="brand">Class teacher</Badge> : null}
                  </div>
                  <CardDescription>
                    {CLASS_LEVEL_LABELS[item.classLevel]}
                    {item.studentCount !== null ? `, ${studentCount(item.studentCount)}` : ''}
                  </CardDescription>
                  {item.subjects.length > 0 ? (
                    <ul className="grid gap-1 text-small">
                      {item.subjects.map((subject) => (
                        <li key={subject.subjectId} className="flex justify-between gap-3">
                          <span className="text-ink-900">{subject.subjectName}</span>
                          <span
                            className={
                              isComplete(subject.completion)
                                ? 'shrink-0 font-semibold text-success-600 tabular-nums'
                                : 'shrink-0 text-ink-600 tabular-nums'
                            }
                          >
                            {completionText(subject.completion) ??
                              studentCount(subject.studentCount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
