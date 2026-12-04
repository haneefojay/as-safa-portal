import type { AcademicContext, OwnStudentProfile } from '@asafa/shared';
import { ClipboardList } from 'lucide-react';
import type { Metadata } from 'next';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer } from '@/lib/api-server';
import { fullName } from '@/lib/names';

export const metadata: Metadata = { title: 'Student home' };

/** FE-1.2: who you are and your results (the list is filled in FE-5). */
export default async function StudentHomePage() {
  const [student, context] = await Promise.all([
    apiServer<OwnStudentProfile>('/me/student'),
    apiServer<AcademicContext>('/academic-context'),
  ]);
  const enrollment = student.currentEnrollment;

  return (
    <>
      <PageHeader
        title={`Welcome, ${student.firstName}`}
        description={termLabel(context) ?? undefined}
      />

      <div className="grid gap-6">
        <Card>
          <CardContent>
            <p className="text-h3">{fullName(student)}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-small sm:grid-cols-3">
              <div>
                <dt className="text-ink-600">Class</dt>
                <dd className="font-semibold">{enrollment?.className ?? 'Not in a class yet'}</dd>
              </div>
              <div>
                <dt className="text-ink-600">Admission Number</dt>
                <dd className="font-semibold">{student.admissionNumber}</dd>
              </div>
              {enrollment?.departmentName ? (
                <div>
                  <dt className="text-ink-600">Department</dt>
                  <dd className="font-semibold">{enrollment.departmentName}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        <section aria-labelledby="my-results" className="grid gap-3">
          <h2 id="my-results" className="text-h2">
            My results
          </h2>
          {/* FE-5 lists each published term here. */}
          <EmptyState
            icon={<ClipboardList />}
            title="No results yet."
            description="Your results appear here when the school publishes them."
          />
        </section>
      </div>
    </>
  );
}
