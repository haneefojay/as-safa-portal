import type { MyResults, OwnStudentProfile } from '@asafa/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { termLabel } from '@/lib/academic';
import { apiServer, getAcademicContext } from '@/lib/api-server';
import { fullName } from '@/lib/names';
import { ResultsList } from './results/results-list';

export const metadata: Metadata = { title: 'Student home' };

/** FE-1.2: who you are; FE-5.2: your published results. */
export default async function StudentHomePage() {
  const [student, context, results] = await Promise.all([
    apiServer<OwnStudentProfile>('/me/student'),
    getAcademicContext(),
    apiServer<MyResults>('/me/results'),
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
          <ResultsList items={results.items} headingLevel="h3" />
        </section>
      </div>
    </>
  );
}
