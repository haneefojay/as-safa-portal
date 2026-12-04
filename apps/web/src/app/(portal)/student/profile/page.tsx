import { type OwnStudentProfile, formatPhoneForDisplay } from '@asafa/shared';
import { KeyRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Facts } from '@/components/facts';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiServer } from '@/lib/api-server';
import { formatDate } from '@/lib/dates';
import { fullName } from '@/lib/names';

export const metadata: Metadata = { title: 'My profile' };

/** FE-1.6: the student's own details, read-only; the school office corrects them. */
export default async function StudentProfilePage() {
  const student = await apiServer<OwnStudentProfile>('/me/student');
  const name = fullName(student);
  const enrollment = student.currentEnrollment;

  return (
    <>
      <PageHeader
        title="My profile"
        description="If anything here is wrong, tell the school office."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <Card>
          <CardHeader className="flex flex-row items-center gap-4">
            {student.hasPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element -- a private, already-small WebP (ADR-0018)
              <img
                src={`/api/v1/students/${student.id}/photo?v=${encodeURIComponent(student.updatedAt)}`}
                alt={`Photo of ${name}`}
                width={64}
                height={64}
                className="size-16 shrink-0 rounded-full border border-line object-cover"
              />
            ) : null}
            <CardTitle>{name}</CardTitle>
          </CardHeader>
          <CardContent>
            <Facts
              items={[
                ['Admission Number', student.admissionNumber],
                ['Student ID', student.studentNumber],
                [
                  'Class',
                  enrollment
                    ? [enrollment.className, enrollment.departmentName].filter(Boolean).join(', ')
                    : 'Not in a class this session',
                ],
                ['Date of birth', formatDate(student.dateOfBirth)],
                ["Parent's phone", formatPhoneForDisplay(student.parentPhone)],
                ['State of origin', student.stateOfOrigin],
                ['Residency', student.residency === 'DAY' ? 'Day student' : 'Boarding'],
                ['Home address', student.homeAddress],
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Login</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Facts items={[['Login ID', student.admissionNumber]]} />
            <Button asChild variant="secondary">
              <Link href="/change-password">
                <KeyRound aria-hidden="true" />
                Change password
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
