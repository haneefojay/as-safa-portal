import { MessageSquareText } from 'lucide-react';
import type { Metadata } from 'next';
import { Role } from '@asafa/shared';
import { PageHeader } from '@/components/page-header';
import { getCurrentUser } from '@/lib/api-server';
import { SmsLog } from './sms-log';

export const metadata: Metadata = { title: 'SMS log' };

/** FE-6.2: every text the portal sent or tried to send, newest first. Admins only (layout). */
export default async function SmsLogPage() {
  const me = await getCurrentUser();
  return (
    <>
      <PageHeader
        title="SMS log"
        icon={<MessageSquareText />}
        description="Every results text and announcement, newest first. Phone numbers and links are hidden."
      />
      <SmsLog canSendAnnouncements={me?.user.role === Role.SUPER_ADMIN} />
    </>
  );
}
