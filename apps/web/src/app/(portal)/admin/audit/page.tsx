import { ScrollText } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { AuditLog } from './audit-log';

export const metadata: Metadata = { title: 'Audit log' };

export default function AuditPage() {
  return (
    <>
      <PageHeader
        title="Audit log"
        icon={<ScrollText />}
        description="Who changed what, and when. Newest first. Entries cannot be edited or removed."
      />
      <AuditLog />
    </>
  );
}
