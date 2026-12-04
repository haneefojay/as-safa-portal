import { FileSpreadsheet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { newImportHref } from '@/lib/imports';
import { ImportsHistory } from './imports-history';

export const metadata: Metadata = { title: 'Imports' };

/** FE-3.1: recent imports, and where a new one starts. */
export default function ImportsPage() {
  return (
    <>
      <PageHeader
        title="Imports"
        icon={<FileSpreadsheet />}
        description="Add many students or teachers at once from an Excel spreadsheet."
        actions={
          <>
            <Button asChild>
              <Link href={newImportHref('STUDENTS')}>Import students</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={newImportHref('TEACHERS')}>Import teachers</Link>
            </Button>
          </>
        }
      />
      <ImportsHistory />
    </>
  );
}
