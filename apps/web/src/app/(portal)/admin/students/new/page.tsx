import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { getClassOptions } from '@/lib/class-options';
import { NewStudent } from './new-student';

export const metadata: Metadata = { title: 'Add student' };

export default async function NewStudentPage() {
  const options = await getClassOptions();
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Add student"
        description="The student gets a login straight away. You will see their password once."
        context={
          <Link href="/admin/students" className="font-semibold text-brand-600 hover:underline">
            Students
          </Link>
        }
      />
      <NewStudent options={options} />
    </div>
  );
}
