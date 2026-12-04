import { UserPlus, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { TeachersList } from './teachers-list';

export const metadata: Metadata = { title: 'Teachers' };

export default function TeachersPage() {
  return (
    <>
      <PageHeader
        title="Teachers"
        icon={<Users />}
        description="Find a teacher by name, Teacher ID or phone number."
        actions={
          <Button asChild>
            <Link href="/admin/teachers/new">
              <UserPlus aria-hidden="true" />
              Add teacher
            </Link>
          </Button>
        }
      />
      <TeachersList />
    </>
  );
}
