import { type OwnTeacherProfile, formatPhoneForDisplay } from '@asafa/shared';
import { KeyRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Facts } from '@/components/facts';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiServer } from '@/lib/api-server';
import { fullName } from '@/lib/names';

export const metadata: Metadata = { title: 'My profile' };

/** FE-1.6: the teacher's own details, read-only; an Admin corrects them. Classes are on Home. */
export default async function TeacherProfilePage() {
  const teacher = await apiServer<OwnTeacherProfile>('/me/teacher');

  return (
    <>
      <PageHeader
        title="My profile"
        description="If anything here is wrong, ask an Admin to correct it."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle>{fullName(teacher)}</CardTitle>
          </CardHeader>
          <CardContent>
            <Facts
              items={[
                ['Teacher ID', teacher.teacherNumber],
                ['Phone', formatPhoneForDisplay(teacher.phone)],
                ['First name', teacher.firstName],
                ['Surname', teacher.lastName],
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Login</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Facts items={[['Login ID', teacher.teacherNumber]]} />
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
