import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { NewTeacher } from './new-teacher';

export const metadata: Metadata = { title: 'Add teacher' };

export default function NewTeacherPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title="Add teacher"
        description="The teacher gets a login straight away. You will see their password once."
        context={
          <Link href="/admin/teachers" className="font-semibold text-brand-600 hover:underline">
            Teachers
          </Link>
        }
      />
      <NewTeacher />
    </div>
  );
}
