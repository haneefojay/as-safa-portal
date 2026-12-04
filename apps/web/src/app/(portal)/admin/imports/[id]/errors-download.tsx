'use client';

import type { ImportBatch } from '@asafa/shared';
import { Download } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';

/**
 * "Download rows with errors": the invalid rows as uploaded plus an Errors column, on a sheet
 * that uploads straight back once fixed (BE-3.2 `errors.xlsx`).
 */
export function ErrorsDownload({ batch }: { batch: Pick<ImportBatch, 'id' | 'fileName'> }) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      await downloadFile(
        `/imports/${batch.id}/errors.xlsx`,
        `${batch.fileName.replace(/\.xlsx$/i, '')} - rows with errors.xlsx`,
      );
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      <div>
        <Button variant="secondary" loading={pending} onClick={() => void download()}>
          <Download aria-hidden="true" />
          Download rows with errors
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-small text-danger-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
