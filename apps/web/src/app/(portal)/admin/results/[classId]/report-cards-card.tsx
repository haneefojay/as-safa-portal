'use client';

import type { JobStarted, JobStatus } from '@asafa/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Printer, Table2 } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { ProgressBar } from '@/components/progress-bar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';

/** BE-5.2: poll the job every 2 s while it is queued or running (FE-5.3). */
export const JOB_POLL_MS = 2000;

function isRunning(job: JobStatus | undefined): boolean {
  return !job || job.state === 'waiting' || job.state === 'active';
}

type ReportCardsCardProps = {
  classId: string;
  termId: string;
  className: string;
  /** `First Term, 2026/2027`. */
  term: string;
  studentCount: number;
  broadsheetHref: string;
};

/**
 * FE-5.3 whole-class printing, and the way to the broadsheet (FE-5.4). "Print all report cards"
 * starts a job that renders one PDF with a page per student; the bar shows progress until the
 * file can be downloaded. A failed or expired job starts again from "Try again". Starting twice
 * is harmless: the API hands back the same Admin's running job for this class and term.
 */
export function ReportCardsCard({
  classId,
  termId,
  className,
  term,
  studentCount,
  broadsheetHref,
}: ReportCardsCardProps) {
  const [jobId, setJobId] = React.useState<string | null>(null);
  // Bumped on every start, so a job id the API hands back again is polled afresh.
  const [run, setRun] = React.useState(0);
  const [downloading, setDownloading] = React.useState(false);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);

  const start = useMutation({
    mutationFn: () =>
      apiClient.post<JobStarted>(
        `/classes/${encodeURIComponent(classId)}/terms/${encodeURIComponent(termId)}/report-cards/bulk-pdf`,
      ),
    onSuccess: ({ jobId: id }) => {
      setDownloadError(null);
      setJobId(id);
      setRun((n) => n + 1);
    },
  });

  const status = useQuery({
    queryKey: ['jobs', jobId, run],
    queryFn: ({ signal }) =>
      apiClient.get<JobStatus>(`/jobs/${encodeURIComponent(jobId ?? '')}`, { signal }),
    enabled: jobId !== null,
    staleTime: 0,
    refetchInterval: (query) => (isRunning(query.state.data) ? JOB_POLL_MS : false),
  });

  const job = jobId ? status.data : undefined;
  const running = start.isPending || (jobId !== null && isRunning(job) && !status.isError);

  async function download(id: string) {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadFile(
        `/jobs/${encodeURIComponent(id)}/download`,
        `${className} report cards, ${term}.pdf`,
      );
    } catch (caught) {
      setDownloadError(friendlyMessage(caught));
    } finally {
      setDownloading(false);
    }
  }

  const startButton = (label: string) => (
    <Button
      variant="secondary"
      loading={start.isPending}
      onClick={() => start.mutate()}
      disabled={studentCount === 0}
    >
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );

  let body: React.ReactNode;
  if (start.isError && !jobId) {
    body = (
      <Notice tone="danger" title="Printing could not start." action={startButton('Try again')}>
        {friendlyMessage(start.error)}
      </Notice>
    );
  } else if (!jobId) {
    body = <div>{startButton('Print all report cards')}</div>;
  } else if (status.isError) {
    body = (
      <Notice
        tone="danger"
        title="We lost track of the printing."
        action={
          <Button variant="secondary" onClick={() => void status.refetch()}>
            Check again
          </Button>
        }
      >
        {friendlyMessage(status.error)}
      </Notice>
    );
  } else if (job?.state === 'completed') {
    body = (
      <div className="grid gap-2">
        <p className="text-small text-ink-900">
          Ready: {job.progress.total} report cards in one PDF, a page per student. The file is kept
          for 24 hours.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            loading={downloading}
            onClick={() => void download(job.jobId)}
          >
            <Download aria-hidden="true" />
            Download PDF
          </Button>
          <Button variant="ghost" onClick={() => start.mutate()} loading={start.isPending}>
            Print again
          </Button>
        </div>
        {downloadError ? (
          <p role="alert" className="text-small text-danger-600">
            {downloadError}
          </p>
        ) : null}
      </div>
    );
  } else if (job?.state === 'failed' || job?.state === 'expired') {
    body = (
      <Notice
        tone="danger"
        title={
          job.state === 'failed'
            ? 'Printing stopped before it finished.'
            : 'The printed file has been deleted.'
        }
        action={startButton('Try again')}
      >
        {job.state === 'failed'
          ? 'Nothing was lost. Try again in a minute.'
          : 'Printed files are kept for 24 hours. Start again to make a fresh one.'}
      </Notice>
    );
  } else {
    const done = job?.progress.done ?? 0;
    const total = job?.progress.total ?? studentCount;
    body = (
      <div className="grid gap-1.5">
        <p className="text-small text-ink-600">
          {job?.state === 'active'
            ? `Printing report cards (${done} of ${total})…`
            : 'Waiting to start…'}
        </p>
        <ProgressBar
          percent={total > 0 ? (done / total) * 100 : 0}
          label={`Report cards printed for ${className}`}
          valueText={`${done} of ${total} students`}
        />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardLabel>Report cards and broadsheet</CardLabel>
          <CardDescription>
            Print every report card in {className} as one PDF, or open the broadsheet.
          </CardDescription>
        </div>
        <Button asChild variant="secondary" size="sm" className="rounded-full">
          <Link href={broadsheetHref}>
            <Table2 aria-hidden="true" />
            Open broadsheet
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <div aria-live="polite" aria-busy={running || undefined}>
          {body}
        </div>
      </CardContent>
    </Card>
  );
}
