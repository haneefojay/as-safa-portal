import { GraduationCap, UserPlus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { getClassOptions } from '@/lib/class-options';
import { StudentsList } from './students-list';

export const metadata: Metadata = { title: 'Students' };

export default async function StudentsPage() {
  const options = await getClassOptions();
  return (
    <>
      <PageHeader
        title="Students"
        icon={<GraduationCap />}
        description="Find a student by name, Student ID or Admission Number."
        actions={
          <Button asChild>
            <Link href="/admin/students/new">
              <UserPlus aria-hidden="true" />
              Add student
            </Link>
          </Button>
        }
      />
      <StudentsList options={options} />
    </>
  );
}
