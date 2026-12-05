import { Megaphone, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { AnnouncementHistory } from './announcement-history';

export const metadata: Metadata = { title: 'Announcements' };

/** FE-6.3: announcements sent to parents, newest first. Admins only (layout). */
export default function AnnouncementsPage() {
  return (
    <>
      <PageHeader
        title="Announcements"
        icon={<Megaphone />}
        description="Texts sent to every parent, newest first, with how many went out."
        actions={
          <Button asChild>
            <Link href="/admin/announcements/new">
              <Plus aria-hidden="true" />
              New announcement
            </Link>
          </Button>
        }
      />
      <AnnouncementHistory />
    </>
  );
}
