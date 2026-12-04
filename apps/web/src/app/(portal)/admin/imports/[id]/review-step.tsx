'use client';

import {
  type ImportBatch,
  type ImportCommitMode,
  type ImportCommitResult,
  type ImportRowStatus,
  importRowStatusSchema,
} from '@asafa/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { newIdempotencyKey } from '@/lib/idempotency';
import { commitCount, countOf, importNoun } from '@/lib/imports';
import { useListParams } from '@/lib/use-list-params';
import { cn } from '@/lib/utils';
import { ErrorsDownload } from './errors-download';
import { fetchImportRows, importKey, importRowsKey, withoutRows } from './queries';
import { rowColumns } from './rows-table';

const FILTER_KEYS = ['status'] as const;

/**
 * A commit whose outcome we do not know: the connection dropped, the server timed out, or a
 * first attempt is still running. Retrying with the same Idempotency-Key is safe.
 */
function isUncertain(error: unknown): boolean {
  if (!isApiError(error)) return false;
  return error.status === 0 || error.status >= 500 || error.code === 'IMPORT_IN_PROGRESS';
}

/** FE-3.1 step 2: what the file holds, what is wrong with it, and the commit. */
export function ReviewStep({ batch }: { batch: ImportBatch }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { values, page, update } = useListParams(FILTER_KEYS);
  const parsedStatus = importRowStatusSchema.safeParse(values.status);
  const status = parsedStatus.success ? parsedStatus.data : null;
  const { summary, type } = batch;
  const noun = importNoun(type);

  const rows = useQuery({
    queryKey: importRowsKey(batch.id, status, page),
    queryFn: async ({ signal }) => {
      const detail = await fetchImportRows(batch.id, status, page, signal);
      // Keep the step in step: another tab may have committed it, or it may have expired.
      if (detail.status !== batch.status) {
        queryClient.setQueryData(importKey(batch.id), withoutRows(detail));
      }
      return detail.rows;
    },
    placeholderData: keepPreviousData,
  });

  const [mode, setMode] = React.useState<ImportCommitMode>('create-only');
  const [confirming, setConfirming] = React.useState<'commit' | 'discard' | null>(null);
  const [uncertain, setUncertain] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const [retryError, setRetryError] = React.useState<string | null>(null);
  // One key per mode, reused on every retry of that mode, so a repeat never commits twice.
  const keys = React.useRef<Partial<Record<ImportCommitMode, string>>>({});

  const count = commitCount(summary, mode);
  const columns = React.useMemo(() => rowColumns(type), [type]);

  async function commit(): Promise<void> {
    const key = (keys.current[mode] ??= newIdempotencyKey());
    try {
      const result = await apiClient.post<ImportCommitResult>(
        `/imports/${batch.id}/commit`,
        { mode },
        { headers: { 'Idempotency-Key': key } },
      );
      setUncertain(false);
      setConfirming(null);
      toast.success(
        `Imported: ${countOf(result.created, importNoun(type, 1), noun)} added${
          result.updated > 0 ? `, ${result.updated.toLocaleString('en-NG')} updated` : ''
        }.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['imports'] });
      void queryClient.invalidateQueries({
        queryKey: [type === 'STUDENTS' ? 'students' : 'teachers'],
      });
      await queryClient.invalidateQueries({ queryKey: importKey(batch.id) });
    } catch (error) {
      if (isApiError(error) && error.code === 'IMPORT_ALREADY_COMMITTED') {
        setConfirming(null);
        await queryClient.invalidateQueries({ queryKey: importKey(batch.id) });
        return;
      }
      if (isUncertain(error)) {
        setConfirming(null);
        setUncertain(true);
        return;
      }
      if (isApiError(error) && error.code === 'IMPORT_EXPIRED') {
        setConfirming(null);
        await queryClient.invalidateQueries({ queryKey: importKey(batch.id) });
        return;
      }
      throw error;
    }
  }

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      await commit();
    } catch (error) {
      setRetryError(friendlyMessage(error));
    } finally {
      setRetrying(false);
    }
  }

  async function discard() {
    await apiClient.delete(`/imports/${batch.id}`);
    void queryClient.invalidateQueries({ queryKey: ['imports'] });
    toast.success('Import discarded. Nothing was saved.');
    router.push('/admin/imports');
  }

  const chips: { status: ImportRowStatus; label: string; value: number; hint: string }[] = [
    { status: 'valid', label: 'To create', value: summary.creates, hint: `New ${noun}` },
    { status: 'update', label: 'To update', value: summary.updates, hint: 'Already in the portal' },
    { status: 'invalid', label: 'Have errors', value: summary.invalid, hint: 'Not imported' },
    {
      status: 'duplicate',
      label: 'Duplicates',
      value: summary.duplicates,
      hint: 'Repeat an earlier row',
    },
  ];

  return (
    <div className="grid gap-6">
      {uncertain ? (
        <Notice
          tone="danger"
          title="We could not confirm the import was saved"
          action={
            <div className="grid gap-1.5">
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={retrying}
                  onClick={() => void retry()}
                >
                  Try again
                </Button>
              </div>
              {retryError ? (
                <p role="alert" className="text-small text-danger-600">
                  {retryError}
                </p>
              ) : null}
            </div>
          }
        >
          The connection dropped, or the import is still being saved. Trying again is safe: it
          repeats the same request, so nobody is added twice.
        </Notice>
      ) : null}

      <section aria-labelledby="summary-title" className="grid gap-3">
        <h2 id="summary-title" className="text-h2">
          {countOf(summary.total, 'row')} checked
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {chips.map((chip) => {
            const active = status === chip.status;
            return (
              <button
                key={chip.status}
                type="button"
                aria-pressed={active}
                onClick={() => update({ status: active ? null : chip.status })}
                className={cn(
                  'rounded-lg border bg-paper p-4 text-left shadow-1 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2',
                  active
                    ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                    : 'border-line hover:border-brand-500',
                )}
              >
                <span className="block text-small text-ink-600">{chip.label}</span>
                <span
                  className={cn(
                    'mt-1 block text-stat tabular-nums',
                    chip.status === 'invalid' && chip.value > 0
                      ? 'text-danger-600'
                      : 'text-ink-900',
                  )}
                >
                  {chip.value.toLocaleString('en-NG')}
                </span>
                <span className="block text-small text-ink-600">{chip.hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      {summary.invalid > 0 ? (
        <Notice
          tone="warning"
          title={`${countOf(summary.invalid, 'row')} ${summary.invalid === 1 ? 'has' : 'have'} errors and will not be imported`}
          action={<ErrorsDownload batch={batch} />}
        >
          Import the valid rows now. Then download the rows with errors, fix them in Excel using the
          Errors column, and upload that file: only those rows are checked again.
        </Notice>
      ) : null}

      <section aria-labelledby="rows-title" className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="rows-title" className="text-h3">
            {status
              ? `Rows: ${chips.find((chip) => chip.status === status)?.label.toLowerCase()}`
              : 'All rows'}
          </h2>
          {status ? (
            <Button variant="link" onClick={() => update({ status: null })}>
              Show all rows
            </Button>
          ) : null}
        </div>
        <DataTable
          label={`Rows in ${batch.fileName}`}
          columns={columns}
          data={rows.data?.items ?? []}
          getRowId={(row) => String(row.rowNumber)}
          loading={rows.isPending}
          error={
            rows.isError ? (
              <ErrorState
                title="Could not load the rows."
                description={friendlyMessage(rows.error)}
                onRetry={() => void rows.refetch()}
                retrying={rows.isFetching}
              />
            ) : null
          }
          empty={
            <EmptyState
              title={status ? 'No rows with this status.' : 'This file has no rows.'}
              action={
                status ? (
                  <Button variant="secondary" onClick={() => update({ status: null })}>
                    Show all rows
                  </Button>
                ) : null
              }
            />
          }
          pagination={
            rows.data
              ? {
                  page: rows.data.page,
                  pageSize: rows.data.pageSize,
                  total: rows.data.total,
                  noun: 'rows',
                }
              : undefined
          }
          onPageChange={(next) => update({ page: next })}
        />
      </section>

      <Card>
        <CardHeader className="grid gap-1">
          <CardTitle>Import the valid rows</CardTitle>
          <CardDescription>
            Nothing is saved until you import. This check is kept until{' '}
            {formatDateTime(batch.expiresAt)}.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          {summary.updates > 0 ? (
            <fieldset className="grid gap-3">
              <legend className="mb-3 text-small font-semibold text-ink-600">
                {countOf(summary.updates, 'row')} {summary.updates === 1 ? 'matches' : 'match'}{' '}
                {noun} already in the portal
              </legend>
              <RadioGroup
                value={mode}
                onValueChange={(value) => setMode(value as ImportCommitMode)}
                aria-label="What to do with matching rows"
              >
                <ModeOption
                  value="create-only"
                  title={`Add new ${noun} only`}
                  description={`Leave the ${countOf(summary.updates, importNoun(type, 1), noun)} already in the portal as they are.`}
                />
                <ModeOption
                  value="create-and-update"
                  title={`Add new ${noun} and update existing ones`}
                  description="Change their details to what the spreadsheet says. Passwords are never changed."
                />
              </RadioGroup>
            </fieldset>
          ) : null}

          {count === 0 ? (
            <p className="text-small text-ink-600">
              {summary.updates > 0 && mode === 'create-only'
                ? `There are no new ${noun} in this file. Choose “update existing ones” to update the matching ${noun}.`
                : 'No row can be imported yet. Download the rows with errors, fix them, and upload the file again.'}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
            <Button size="lg" disabled={count === 0} onClick={() => setConfirming('commit')}>
              Import {count.toLocaleString('en-NG')} valid {count === 1 ? 'row' : 'rows'}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => setConfirming('discard')}>
              Discard this import
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirming === 'commit'}
        onOpenChange={(open) => setConfirming(open ? 'commit' : null)}
        title={`Import ${countOf(count, importNoun(type, 1), noun)}?`}
        description={
          <ul className="grid list-disc gap-1 pl-5">
            {summary.creates > 0 ? (
              <li>
                Adds {countOf(summary.creates, importNoun(type, 1), noun)}, each with a login and a
                temporary password.
              </li>
            ) : null}
            {mode === 'create-and-update' && summary.updates > 0 ? (
              <li>Updates the details of {countOf(summary.updates, importNoun(type, 1), noun)}.</li>
            ) : null}
            {count < summary.total ? (
              <li>Leaves out {countOf(summary.total - count, 'row')}.</li>
            ) : null}
            {summary.creates > 0 ? (
              <li>Then download the login details. They can be downloaded once, within 1 hour.</li>
            ) : null}
          </ul>
        }
        confirmLabel={`Import ${count.toLocaleString('en-NG')} ${count === 1 ? 'row' : 'rows'}`}
        onConfirm={commit}
      />

      <ConfirmDialog
        open={confirming === 'discard'}
        onOpenChange={(open) => setConfirming(open ? 'discard' : null)}
        title="Discard this import?"
        description="The checked rows are deleted. Nothing from this file has been saved, so no student or teacher is affected."
        confirmLabel="Discard import"
        destructive
        onConfirm={discard}
      />
    </div>
  );
}

function ModeOption({
  value,
  title,
  description,
}: {
  value: ImportCommitMode;
  title: string;
  description: string;
}) {
  const id = `mode-${value}`;
  return (
    <div className="flex items-start gap-3">
      <RadioGroupItem value={value} id={id} className="mt-0.5" aria-describedby={`${id}-hint`} />
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="text-body font-semibold text-ink-900">
          {title}
        </Label>
        <p id={`${id}-hint`} className="text-small text-ink-600">
          {description}
        </p>
      </div>
    </div>
  );
}
