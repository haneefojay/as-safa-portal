import { Role } from '@asafa/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { getCurrentUser } from '@/lib/api-server';
import { AnnouncementComposer } from './announcement-composer';

export const metadata: Metadata = { title: 'New announcement' };

/**
 * FE-6.3: one text to every parent of an active student (Q25: no class filter yet). Only the
 * Super Admin sends (Q11); an Admin who opens the address is told so.
 */
export default async function NewAnnouncementPage() {
  const me = await getCurrentUser();
  const canSend = me?.user.role === Role.SUPER_ADMIN;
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
      {canSend ? (
        <AnnouncementComposer />
      ) : (
        <Notice tone="info" title="Only the Super Admin can send announcements.">
          Ask the Super Admin to send it. You can see every announcement sent on the{' '}
          <Link href="/admin/announcements" className="font-semibold text-brand-600 underline">
            Announcements
          </Link>{' '}
          page.
        </Notice>
      )}
    </div>
  );
}
