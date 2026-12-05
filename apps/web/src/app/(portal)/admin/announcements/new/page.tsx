import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { AnnouncementComposer } from './announcement-composer';

export const metadata: Metadata = { title: 'New announcement' };

/** FE-6.3: one text to every parent of an active student (Q25: no class filter yet). */
export default function NewAnnouncementPage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="New announcement"
        description="One text to each parent of an active student this session. A parent with several children gets it once."
        context={
          <Link
            href="/admin/announcements"
            className="font-semibold text-brand-600 hover:underline"
          >
            Announcements
          </Link>
        }
      />
      <AnnouncementComposer />
    </div>
  );
}
