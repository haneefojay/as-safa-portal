'use client';

import type { BroadsheetDetail } from '@asafa/shared';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { authRedirectFor } from '@/lib/auth-redirect';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';
import { cn } from '@/lib/utils';

type Format = 'xlsx' | 'pdf';

type ExportButtonsProps = {
  classId: string;
  termId: string;
  detail: BroadsheetDetail;
  /** `JSS2 broadsheet, First Term 2026-2027`, for when the API sends no file name. */
  baseName: string;
  className?: string;
};

/** FE-5.4: the broadsheet as Excel (values only) or an A4 landscape PDF, in the detail shown. */
export function ExportButtons({
  classId,
  termId,
  detail,
  baseName,
  className,
}: ExportButtonsProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState<Format | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function download(format: Format) {
    setPending(format);
    setError(null);
    try {
      await downloadFile(
        `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/broadsheet.${format}?detail=${detail}`,
        `${baseName}.${format}`,
      );
    } catch (caught) {
      const target = authRedirectFor(
        caught,
        `${window.location.pathname}${window.location.search}`,
      );
      if (target) router.replace(target);
      else setError(friendlyMessage(caught));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className={cn('grid gap-1.5', className)}>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          loading={pending === 'xlsx'}
          onClick={() => void download('xlsx')}
        >
          <FileSpreadsheet aria-hidden="true" />
          Download Excel
        </Button>
        <Button
          variant="secondary"
          loading={pending === 'pdf'}
          onClick={() => void download('pdf')}
        >
          <FileText aria-hidden="true" />
          Download PDF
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
