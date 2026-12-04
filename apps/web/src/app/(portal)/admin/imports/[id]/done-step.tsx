'use client';

import type { ImportBatch } from '@asafa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Download } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardLabel,
  CardTitle,
} from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { isApiError } from '@/lib/api-client';
import { formatDateTime, formatTime, formatTimestampDate } from '@/lib/dates';
import { downloadFile } from '@/lib/download';
import { friendlyMessage } from '@/lib/error-messages';
import { countOf, credentialsState, importNoun, newImportHref } from '@/lib/imports';
import { ErrorsDownload } from './errors-download';
import { fetchImport, importKey } from './queries';

type DownloadProblem =
  /** The zip was released (and deleted) but did not arrive: only password resets help now. */
  { kind: 'lost' } | { kind: 'error'; message: string };

/** FE-3.1 step 3: what was saved, the one-time login details, and how to fix the rest. */
export function DoneStep({ batch }: { batch: ImportBatch }) {
  const me = useAuth();
  const queryClient = useQueryClient();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const [downloading, setDownloading] = React.useState(false);
  const [problem, setProblem] = React.useState<DownloadProblem | null>(null);

  // Arriving here from the review: move focus to the result, so it is announced.
  React.useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const result = batch.commitResult ?? { created: 0, updated: 0, skipped: 0 };
  const state = credentialsState(batch);
  const one = importNoun(batch.type, 1);
  const many = importNoun(batch.type);
  const listHref = batch.type === 'STUDENTS' ? '/admin/students' : '/admin/teachers';

  async function downloadCredentials() {
    setDownloading(true);
    setProblem(null);
    try {
      await downloadFile(`/imports/${batch.id}/credentials.zip`, 'login-details.zip');
      toast.success('Login details downloaded.');
      await queryClient.invalidateQueries({ queryKey: importKey(batch.id) });
    } catch (error) {
      // The server releases the zip once. Whether this attempt used it up, only a fresh read says.
      const latest = await queryClient
        .fetchQuery({
          queryKey: importKey(batch.id),
          queryFn: () => fetchImport(batch.id),
          staleTime: 0,
        })
        .catch(() => null);
      const consumed = Boolean(latest?.credentialsDownloadedAt);
      if (consumed && !(isApiError(error) && error.code === 'CREDENTIALS_ALREADY_DOWNLOADED')) {
        setProblem({ kind: 'lost' });
      } else {
        setProblem({ kind: 'error', message: friendlyMessage(error) });
      }
    } finally {
      setDownloading(false);
    }
  }

  const downloadedBy =
    batch.credentialsDownloadedBy?.id === me.user.id
      ? 'you'
      : (batch.credentialsDownloadedBy?.displayName ?? 'an Admin');

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader className="grid gap-1">
          <CardTitle
            ref={headingRef}
            tabIndex={-1}
            className="flex items-center gap-2 text-h2 outline-none"
          >
            <CircleCheck className="size-6 text-success-600" aria-hidden="true" />
            Import saved
          </CardTitle>
          <CardDescription>
            {batch.committedAt ? `Saved ${formatDateTime(batch.committedAt)}` : 'Saved'}
            {batch.committedBy ? ` by ${batch.committedBy.displayName}` : ''}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 gap-3">
            {(
              [
                ['Added', result.created],
                ['Updated', result.updated],
                ['Left out', result.skipped],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="grid gap-0.5">
                <dt className="text-small text-ink-600">{label}</dt>
                <dd className="text-stat text-ink-900 tabular-nums">
                  {value.toLocaleString('en-NG')}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      {state !== 'none' || result.created > 0 ? (
        <Card aria-labelledby="credentials-title">
          <CardHeader className="grid gap-1">
            <CardLabel id="credentials-title">Login details</CardLabel>
            <CardDescription>
              Each new {one}&rsquo;s Login ID and temporary password, as a spreadsheet and as
              printable slips (10 per A4 page) to cut out and hand over.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {state === 'available' && batch.credentialsAvailableUntil ? (
              <>
                <Notice tone="warning" title="You can download these once only">
                  They are deleted after the first download, or at{' '}
                  {formatTime(batch.credentialsAvailableUntil)} if nobody downloads them. Keep the
                  file safe: anyone who has it can log in as these {many}.
                </Notice>
                <div>
                  <Button
                    size="lg"
                    loading={downloading}
                    onClick={() => void downloadCredentials()}
                  >
                    <Download aria-hidden="true" />
                    Download login details (one time only)
                  </Button>
                </div>
              </>
            ) : problem?.kind === 'lost' ? null : state === 'downloaded' &&
              batch.credentialsDownloadedAt ? (
              <p className="flex items-start gap-2 text-body text-ink-900">
                <CircleCheck
                  className="mt-0.5 size-5 shrink-0 text-success-600"
                  aria-hidden="true"
                />
                <span>
                  Downloaded at {formatTime(batch.credentialsDownloadedAt)} on{' '}
                  {formatTimestampDate(batch.credentialsDownloadedAt)} by {downloadedBy}. If a slip
                  is lost, reset that {one}&rsquo;s password from their page.
                </span>
              </p>
            ) : (
              <Notice tone="warning" title="The login details are no longer available">
                They were kept for 1 hour after the import and nobody downloaded them. Reset each
                new {one}&rsquo;s password from their page to give them a new one.
              </Notice>
            )}

            {problem ? (
              <div role="alert">
                {problem.kind === 'lost' ? (
                  <Notice tone="danger" title="The download did not finish">
                    The login details were released and then deleted, so they cannot be downloaded
                    again. Reset each new {one}&rsquo;s password from their page: it shows a new
                    password once.
                  </Notice>
                ) : (
                  <Notice tone="danger" title="Could not download the login details">
                    {problem.message}
                  </Notice>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {result.skipped > 0 ? (
        <Card>
          <CardHeader className="grid gap-1">
            <CardTitle>
              {countOf(result.skipped, 'row')} {result.skipped === 1 ? 'was' : 'were'} not imported
            </CardTitle>
            <CardDescription>
              {batch.summary.invalid > 0
                ? `${countOf(batch.summary.invalid, 'row')} ${batch.summary.invalid === 1 ? 'has' : 'have'} errors: download them, fix them in Excel using the Errors column, and upload that file as a new import.`
                : 'They repeat an earlier row, already match what is in the portal, or were not chosen for updating.'}
            </CardDescription>
          </CardHeader>
          {batch.summary.invalid > 0 ? (
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <ErrorsDownload batch={batch} />
              <Button asChild variant="secondary">
                <Link href={newImportHref(batch.type)}>Upload corrected rows</Link>
              </Button>
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      <p className="flex flex-wrap gap-x-6 gap-y-2 text-body">
        <Link href={listHref} className="font-semibold text-brand-600 hover:underline">
          View {many}
        </Link>
        <Link href="/admin/imports" className="font-semibold text-brand-600 hover:underline">
          Back to imports
        </Link>
      </p>
    </div>
  );
}
