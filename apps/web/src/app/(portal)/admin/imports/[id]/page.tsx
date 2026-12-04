import type { ImportBatchDetail } from '@asafa/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { ImportWizard } from './import-wizard';
import { withoutRows } from './queries';

export const metadata: Metadata = { title: 'Import' };

async function loadBatch(id: string): Promise<ImportBatchDetail> {
  try {
    // The summary only; the review loads its own page of rows.
    return await apiServer<ImportBatchDetail>(`/imports/${encodeURIComponent(id)}?pageSize=1`);
  } catch (error) {
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
}

/** FE-3.1 steps 2 and 3: review a staged import, then the result and login details. */
export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ImportWizard initialBatch={withoutRows(await loadBatch(id))} />;
}
