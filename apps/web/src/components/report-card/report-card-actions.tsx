'use client';

import { Download, Printer } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { authRedirectFor } from '@/lib/auth-redirect';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';
import { cn } from '@/lib/utils';

type ReportCardActionsProps = {
  /** API path of the PDF: `/me/results/:termId/pdf` or `/report-cards/:enrollmentId/:termId/pdf`. */
  pdfPath: string;
  /** Used when the response has no file name: `Bello_Aisha_First_Term_2026-2027.pdf`. */
  fallbackName: string;
  className?: string;
};

/**
 * "Download PDF" and "Print" above a report card (FE-5.2, and the Admin preview). Hidden when
 * printing. A session that ended (students time out after 30 minutes) goes to the login page and
 * comes back here; any other failure is explained beside the buttons.
 */
export function ReportCardActions({ pdfPath, fallbackName, className }: ReportCardActionsProps) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      await downloadFile(pdfPath, fallbackName);
    } catch (caught) {
      const target = authRedirectFor(
        caught,
        `${window.location.pathname}${window.location.search}`,
      );
      if (target) {
        router.replace(target);
        return;
      }
      setError(friendlyMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-print-hide className={cn('grid gap-1.5', className)}>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={pending} onClick={() => void download()}>
          <Download aria-hidden="true" />
          Download PDF
        </Button>
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          Print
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
