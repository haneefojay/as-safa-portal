import { ENQUIRY_RETENTION_MONTHS } from '@asafa/shared';
import { Inbox } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { EnquiriesList } from './enquiries-list';

export const metadata: Metadata = { title: 'Enquiries' };

/** FE-8.3: admissions enquiries from the website, newest first. */
export default function EnquiriesPage() {
  return (
    <>
      <PageHeader
        title="Enquiries"
        icon={<Inbox />}
        description={`Families who asked about admission on the website. Call them back, then mark the enquiry. Enquiries are deleted after ${ENQUIRY_RETENTION_MONTHS} months.`}
      />
      <EnquiriesList />
    </>
  );
}
