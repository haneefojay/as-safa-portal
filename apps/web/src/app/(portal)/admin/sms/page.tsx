import { MessageSquareText } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { SmsLog } from './sms-log';

export const metadata: Metadata = { title: 'SMS log' };

/** FE-6.2: every text the portal sent or tried to send, newest first. Admins only (layout). */
export default function SmsLogPage() {
  return (
    <>
      <PageHeader
        title="SMS log"
        icon={<MessageSquareText />}
        description="Every results text and announcement, newest first. Phone numbers and links are hidden."
      />
      <SmsLog />
    </>
  );
}
