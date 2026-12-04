'use client';

import type { ImportBatch } from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { StepIndicator } from '@/components/step-indicator';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/dates';
import { IMPORT_STEPS, importNoun, newImportHref } from '@/lib/imports';
import { DoneStep } from './done-step';
import { fetchImport, importKey } from './queries';
import { ReviewStep } from './review-step';

/** Picks the step from the batch's status: staged → review, committed → done. */
export function ImportWizard({ initialBatch }: { initialBatch: ImportBatch }) {
  const { data: batch } = useQuery({
    queryKey: importKey(initialBatch.id),
    queryFn: ({ signal }) => fetchImport(initialBatch.id, signal),
    initialData: initialBatch,
  });
  const committed = batch.status === 'COMMITTED';

  return (
    <div className="grid gap-6">
      <div>
        <PageHeader
          className="pb-4"
          title={`Import ${importNoun(batch.type)}`}
          description={
            <>
              <span className="break-all">{batch.fileName}</span>, uploaded{' '}
              {formatDateTime(batch.createdAt)} by {batch.createdBy.displayName}
            </>
          }
          context={
            <Link href="/admin/imports" className="font-semibold text-brand-600 hover:underline">
              Imports
            </Link>
          }
        />
        <StepIndicator steps={IMPORT_STEPS} current={committed ? 2 : 1} label="Import steps" />
      </div>

      {batch.status === 'EXPIRED' ? (
        <Notice
          tone="warning"
          title="This import has expired"
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href={newImportHref(batch.type)}>Upload the file again</Link>
            </Button>
          }
        >
          Uploaded files are checked and kept for 24 hours, then deleted, and nothing from this one
          was saved. Upload the file again to check it.
        </Notice>
      ) : committed ? (
        <DoneStep batch={batch} />
      ) : (
        <ReviewStep batch={batch} />
      )}
    </div>
  );
}
