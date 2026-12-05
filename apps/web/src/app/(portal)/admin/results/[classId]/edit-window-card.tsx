'use client';

import type { Publication } from '@asafa/shared';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { DatePicker } from '@/components/date-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardLabel } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { formatDateTime } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { editWindowUntil } from './edit-window';

/**
 * Added to FE-4.3 (Haneef, 4 Dec 2026): a past, unpublished term can be opened to teachers for
 * corrections for up to 7 days (BE-4.5 `edit-window`). Teachers reach it from their home page.
 */
export function EditWindowCard({
  classId,
  termId,
  termName,
  editableUntil,
}: {
  classId: string;
  termId: string;
  termName: string;
  editableUntil: string | null;
}) {
  const router = useRouter();
  const [date, setDate] = React.useState('');
  const [parsed, setParsed] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const id = React.useId();
  const [now] = React.useState(Date.now);
  const open = editableUntil !== null && new Date(editableUntil).getTime() > now;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const checked = editWindowUntil(parsed);
    if ('error' in checked) {
      setError(checked.error);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiClient.post<Publication>(`/classes/${classId}/terms/${termId}/edit-window`, {
        until: checked.until,
      });
      toast.success('Teachers can correct this term’s scores and comments.');
      setDate('');
      router.refresh();
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader className="grid gap-1">
        <CardLabel>Corrections</CardLabel>
        <CardDescription>
          {open
            ? `Teachers can correct ${termName} scores and comments until ${formatDateTime(editableUntil)}.`
            : `${termName} is closed, so teachers cannot change it. Open it for corrections for up to 7 days.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => void submit(event)}
        >
          <div className="grid gap-1.5 sm:w-56">
            <Label htmlFor={id}>{open ? 'Change the last day' : 'Last day for corrections'}</Label>
            <DatePicker
              id={id}
              value={date}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onValueChange={(iso, raw) => {
                setDate(iso ?? raw);
                setParsed(iso);
                setError(null);
              }}
            />
          </div>
          <Button type="submit" variant="secondary" loading={pending}>
            {open ? 'Change the date' : 'Open for corrections'}
          </Button>
        </form>
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-2 text-small text-danger-600">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
