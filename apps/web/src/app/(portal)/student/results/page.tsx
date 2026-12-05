import type { MyResults } from '@asafa/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { apiServer } from '@/lib/api-server';
import { ResultsList } from './results-list';

export const metadata: Metadata = { title: 'My results' };

/** FE-5.2: every term with published results, newest first. */
export default async function StudentResultsPage() {
  const results = await apiServer<MyResults>('/me/results');
  return (
    <>
      <PageHeader
        title="My results"
        description="Open a term to see your report card, download it or print it."
      />
      <ResultsList items={results.items} />
    </>
  );
}
