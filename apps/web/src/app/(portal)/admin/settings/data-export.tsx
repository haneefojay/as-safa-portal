'use client';

import type { JobStarted, JobStatus } from '@asafa/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileArchive } from 'lucide-react';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { ProgressBar } from '@/components/progress-bar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';
import { JOB_POLL_MS } from '../results/[classId]/report-cards-card';

function isRunning(job: JobStatus | undefined): boolean {
  return !job || job.state === 'waiting' || job.state === 'active';
}

const INCLUDED = [
  'Students, with their class this session',
  'Teachers and Admins',
  'Classes, subjects, departments and who teaches what',
  'Enrollments for every session',
  'Results for every term, one sheet per class',
  'Comments, attendance and conduct',
  'When each class was published',
];

/**
 * FE-9.5 (BE-9.3): the school takes all of its data with it. One job builds a zip of Excel files;
 * the bar shows progress until it can be downloaded. Starting twice is harmless: the API hands
 * back the same Admin's running export. Every download is recorded in the audit log.
 */
export function DataExport() {
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [run, setRun] = React.useState(0);
  const [downloading, setDownloading] = React.useState(false);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);

  const start = useMutation({
    mutationFn: () => apiClient.post<JobStarted>('/exports/full'),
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
      await downloadFile(`/jobs/${encodeURIComponent(id)}/download`, 'School data export.zip');
    } catch (caught) {
      setDownloadError(friendlyMessage(caught));
    } finally {
      setDownloading(false);
    }
  }

  const startButton = (label: string) => (
    <Button loading={start.isPending} onClick={() => start.mutate()}>
      <FileArchive aria-hidden="true" />
      {label}
    </Button>
  );

  let body: React.ReactNode;
  if (start.isError && !jobId) {
    body = (
      <Notice tone="danger" title="The export could not start." action={startButton('Try again')}>
        {friendlyMessage(start.error)}
      </Notice>
    );
  } else if (!jobId) {
    body = <div>{startButton('Export all school data')}</div>;
  } else if (status.isError) {
    body = (
      <Notice
        tone="danger"
        title="We lost track of the export."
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
          Ready: one zip file of Excel workbooks. It is kept for 24 hours.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button loading={downloading} onClick={() => void download(job.jobId)}>
            <Download aria-hidden="true" />
            Download zip
          </Button>
          <Button variant="ghost" onClick={() => start.mutate()} loading={start.isPending}>
            Export again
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
            ? 'The export stopped before it finished.'
            : 'The export file has been deleted.'
        }
        action={startButton('Try again')}
      >
        {job.state === 'failed'
          ? 'Nothing was changed. Try again in a minute.'
          : 'Export files are kept for 24 hours. Start again to make a fresh one.'}
      </Notice>
    );
  } else {
    const done = job?.progress.done ?? 0;
    const total = job?.progress.total ?? 0;
    body = (
      <div className="grid gap-1.5">
        <p className="text-small text-ink-600">
          {job?.state === 'active' && total > 0
            ? `Preparing files (${done} of ${total})…`
            : 'Waiting to start…'}
        </p>
        <ProgressBar
          percent={total > 0 ? (done / total) * 100 : 0}
          label="School data export"
          valueText={`${done} of ${total} files`}
        />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="grid gap-1">
        <CardLabel>Data export</CardLabel>
        <CardDescription>
          Download all of the school&apos;s data as Excel files in one zip, to keep a copy or to
          move to another system.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <h3 className="text-small font-semibold text-ink-900">Included</h3>
            <ul className="list-disc space-y-0.5 pl-5 text-small text-ink-600">
              {INCLUDED.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="grid content-start gap-1">
            <h3 className="text-small font-semibold text-ink-900">Not included</h3>
            <p className="text-small text-ink-600">
              Passwords, parent link codes, SMS texts, photos and signatures.
            </p>
          </div>
        </div>
        <p className="text-small text-ink-600">
          The file holds students&apos; personal data. Keep it safe and delete copies you no longer
          need. Each download is recorded in the audit log.
        </p>
        <div aria-live="polite" aria-busy={running || undefined}>
          {body}
        </div>
      </CardContent>
    </Card>
  );
}
