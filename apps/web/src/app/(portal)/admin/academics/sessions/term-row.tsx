'use client';

import type { AcademicSession, Term } from '@asafa/shared';
import { CalendarCheck, Pencil } from 'lucide-react';
import * as React from 'react';
import { DatePicker } from '@/components/date-picker';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { editedTermProblem } from './term-dates';

type TermRowProps = {
  session: AcademicSession;
  term: Term;
  onSave: (patch: Pick<Term, 'startDate' | 'endDate' | 'nextTermBegins'>) => Promise<void>;
  onActivate: () => void;
};

/** One term: its dates and status; "Edit dates" turns the row into a small form in place. */
export function TermRow({ session, term, onSave, onActivate }: TermRowProps) {
  const [editing, setEditing] = React.useState(false);
  const dated = term.startDate !== null && term.endDate !== null;

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="grid min-w-40 flex-1 gap-0.5">
          <h3 className="flex items-center gap-2 text-body font-semibold">
            {term.name}
            {term.isActive ? <Badge tone="success">Active</Badge> : null}
          </h3>
          <p className="text-small text-ink-600 tabular-nums">
            {dated ? (
              `${formatDate(term.startDate!)} to ${formatDate(term.endDate!)}`
            ) : (
              <span className="text-warning-600">Dates not set</span>
            )}
            {term.nextTermBegins ? (
              <>
                <br className="sm:hidden" />
                <span className="hidden sm:inline">. </span>
                Next term begins {formatDate(term.nextTermBegins)}
              </>
            ) : null}
          </p>
        </div>
        {editing ? null : (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              Edit dates<span className="sr-only">, {term.name}</span>
            </Button>
            {term.isActive ? null : (
              <Button
                variant="secondary"
                size="sm"
                onClick={onActivate}
                disabled={!dated}
                title={dated ? undefined : 'Add the term’s dates first'}
              >
                <CalendarCheck aria-hidden="true" />
                Make active<span className="sr-only">: {term.name}</span>
              </Button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <TermDatesForm
          session={session}
          term={term}
          onCancel={() => setEditing(false)}
          onSave={async (patch) => {
            await onSave(patch);
            setEditing(false);
          }}
        />
      ) : null}
    </li>
  );
}

function TermDatesForm({
  session,
  term,
  onSave,
  onCancel,
}: {
  session: AcademicSession;
  term: Term;
  onSave: TermRowProps['onSave'];
  onCancel: () => void;
}) {
  const [startDate, setStartDate] = React.useState(term.startDate ?? '');
  const [endDate, setEndDate] = React.useState(term.endDate ?? '');
  const [nextTermBegins, setNextTermBegins] = React.useState(term.nextTermBegins ?? '');
  // A date typed but not yet valid (e.g. "31/02/2027") blocks saving with its own message.
  const [unreadable, setUnreadable] = React.useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [apiError, setApiError] = React.useState<string | null>(null);

  const edited = {
    number: term.number,
    startDate: startDate || null,
    endDate: endDate || null,
    nextTermBegins: nextTermBegins || null,
  };
  const problem =
    unreadable.size > 0
      ? 'Use a real date, written DD/MM/YYYY.'
      : editedTermProblem(session, session.terms, edited);
  const fromYear = Number(session.startDate.slice(0, 4));

  function field(name: string, set: (value: string) => void) {
    return (iso: string | null, raw: string) => {
      set(iso ?? '');
      setUnreadable((old) => {
        const next = new Set(old);
        if (iso === null && raw.trim() !== '') next.add(name);
        else next.delete(name);
        return next;
      });
    };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setApiError(null);
    if (problem) return;
    setSaving(true);
    try {
      await onSave({
        startDate: edited.startDate,
        endDate: edited.endDate,
        nextTermBegins: edited.nextTermBegins,
      });
    } catch (error) {
      setApiError(friendlyMessage(error));
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      aria-label={`${term.name} dates`}
      className="mt-4 grid gap-4 rounded-lg bg-subtle p-4"
      onSubmit={(event) => void submit(event)}
    >
      <FormAlert message={apiError ?? (submitted ? problem : null)} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Starts">
          <FormControl>
            <DatePicker
              value={startDate}
              onValueChange={field('start', setStartDate)}
              fromYear={fromYear}
              toYear={fromYear + 1}
              autoFocus
            />
          </FormControl>
        </FormField>
        <FormField label="Ends">
          <FormControl>
            <DatePicker
              value={endDate}
              onValueChange={field('end', setEndDate)}
              fromYear={fromYear}
              toYear={fromYear + 1}
            />
          </FormControl>
        </FormField>
        <FormField label="Next term begins" optional helper="Printed on the report card.">
          <FormControl>
            <DatePicker
              value={nextTermBegins}
              onValueChange={field('next', setNextTermBegins)}
              fromYear={fromYear}
              toYear={fromYear + 2}
            />
          </FormControl>
        </FormField>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={submitted && problem !== null}>
          Save dates
        </Button>
      </div>
    </form>
  );
}
