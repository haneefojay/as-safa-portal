'use client';

import type { ImportBatch, ImportType } from '@asafa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { friendlyMessage } from '@/lib/error-messages';
import { IMPORT_LIMITS_TEXT, checkImportFile } from '@/lib/imports';
import { uploadWithProgress } from '@/lib/upload';
import { cn } from '@/lib/utils';

const ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Upload =
  | { phase: 'idle' }
  | { phase: 'sending'; fileName: string; progress: number }
  /** Sent; the API is reading and checking every row, then we move to the review. */
  | { phase: 'checking'; fileName: string };

/**
 * FE-3.1 step 1: drop zone and file picker. The file is checked here (type, size), sent with
 * progress, then parsed and validated by the API; its problems (wrong type, no header row,
 * too many rows) come back as INVALID_FILE with a message written for the case.
 */
export function UploadStep({ type, disabled = false }: { type: ImportType; disabled?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [upload, setUpload] = React.useState<Upload>({ phase: 'idle' });
  const [error, setError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const busy = upload.phase !== 'idle';

  async function send(file: File) {
    if (busy || disabled) return;
    const problem = checkImportFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setUpload({ phase: 'sending', fileName: file.name, progress: 0 });
    const body = new FormData();
    body.append('file', file);
    try {
      const batch = await uploadWithProgress<ImportBatch>(
        'POST',
        `/imports/${type === 'STUDENTS' ? 'students' : 'teachers'}`,
        body,
        (progress) =>
          setUpload(
            progress >= 1
              ? { phase: 'checking', fileName: file.name }
              : { phase: 'sending', fileName: file.name, progress },
          ),
      );
      setUpload({ phase: 'checking', fileName: file.name });
      void queryClient.invalidateQueries({ queryKey: ['imports'] });
      router.push(`/admin/imports/${batch.id}`);
    } catch (caught) {
      setError(friendlyMessage(caught));
      setUpload({ phase: 'idle' });
    }
  }

  function onDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void send(file);
  }

  const status =
    upload.phase === 'sending'
      ? `Uploading ${upload.fileName}… ${Math.round(upload.progress * 100)}%`
      : upload.phase === 'checking'
        ? `Checking every row of ${upload.fileName}…`
        : '';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload the spreadsheet</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy && !disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors duration-150',
            dragging ? 'border-brand-600 bg-brand-50' : 'border-line-strong/50 bg-subtle',
            disabled && 'opacity-60',
          )}
        >
          <FileSpreadsheet className="size-8 text-brand-500" aria-hidden="true" />
          <p className="text-body text-ink-900">
            <span className="hidden sm:inline">Drag the file here, or choose it.</span>
            <span className="sm:hidden">Choose the file from your phone.</span>
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            disabled={disabled}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void send(file);
            }}
          />
          <Button loading={busy} disabled={disabled} onClick={() => inputRef.current?.click()}>
            Choose file
          </Button>
          <p className="text-small text-ink-600">{IMPORT_LIMITS_TEXT}</p>
        </div>

        {upload.phase === 'sending' ? (
          <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div
              className="h-full bg-brand-600 transition-[width] duration-150"
              style={{ width: `${Math.round(upload.progress * 100)}%` }}
            />
          </div>
        ) : null}
        <p className="text-small text-ink-600 empty:hidden" aria-live="polite">
          {status}
        </p>

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-danger-600/30 bg-danger-50 p-4 text-small"
          >
            <p className="font-semibold text-ink-900">This file could not be used.</p>
            <p className="mt-1 text-ink-600">{error}</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
