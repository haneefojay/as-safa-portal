import { Role } from '@asafa/shared';
import { Megaphone, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { getCurrentUser } from '@/lib/api-server';
import { AnnouncementHistory } from './announcement-history';

export const metadata: Metadata = { title: 'Announcements' };

/**
 * FE-6.3: announcements sent to parents, newest first. Admins read it (layout); only the Super
 * Admin sends (Q11).
 */
export default async function AnnouncementsPage() {
  const me = await getCurrentUser();
  const canSend = me?.user.role === Role.SUPER_ADMIN;
  return (
    <>
      <PageHeader
        title="Announcements"
        icon={<Megaphone />}
        description={
          canSend
            ? 'Texts sent to every parent, newest first, with how many went out.'
            : 'Texts sent to every parent, newest first. Only the Super Admin sends announcements.'
        }
        actions={
          canSend ? (
            <Button asChild>
              <Link href="/admin/announcements/new">
                <Plus aria-hidden="true" />
                New announcement
              </Link>
            </Button>
          ) : undefined
        }
      />
      <AnnouncementHistory canSend={canSend} />
    </>
  );
}
