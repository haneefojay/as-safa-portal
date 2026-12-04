'use client';

import {
  type AcademicSession,
  type CreateSessionRequest,
  MAX_PAGE_SIZE,
  type Paginated,
  type Term,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CalendarRange, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { friendlyMessage } from '@/lib/error-messages';
import { SessionFormDialog } from './session-form-dialog';
import { nextSessionName } from './session-name';
import { TermRow } from './term-row';

const QUERY_KEY = ['sessions'];

const STATUS: Record<AcademicSession['status'], { label: string; tone: 'brand' | 'neutral' }> = {
  CURRENT: { label: 'Current', tone: 'brand' },
  UPCOMING: { label: 'Upcoming', tone: 'neutral' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

type Activation = { session: AcademicSession; term: Term };

/** FE-2.1: sessions with their three terms; term dates edited in place; one term made active. */
export function SessionsManager({ initial }: { initial: Paginated<AcademicSession> }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<AcademicSession>>('/sessions', {
        signal,
        query: { pageSize: MAX_PAGE_SIZE },
      }),
    initialData: initial,
  });
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AcademicSession | null>(null);
  const [activation, setActivation] = React.useState<Activation | null>(null);
  const [activateOpen, setActivateOpen] = React.useState(false);

  const sessions = query.data.items;
  const activeTerm = sessions.flatMap((s) => s.terms).find((t) => t.isActive);

  function replaceSession(next: AcademicSession) {
    queryClient.setQueryData<Paginated<AcademicSession>>(QUERY_KEY, (old) =>
      old ? { ...old, items: old.items.map((s) => (s.id === next.id ? next : s)) } : old,
    );
  }

  async function saveSession(values: CreateSessionRequest) {
    if (editing) {
      const saved = await apiClient.patch<AcademicSession>(`/sessions/${editing.id}`, values);
      replaceSession(saved);
      toast.success(`${saved.name} saved.`);
    } else {
      const created = await apiClient.post<AcademicSession>('/sessions', values);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(`${created.name} added. Fill in its term dates next.`);
    }
    // The header shows the session name, so a rename must reach it.
    router.refresh();
    setFormOpen(false);
  }

  async function saveTerm(term: Term, patch: Partial<Term>) {
    const saved = await apiClient.patch<Term>(`/terms/${term.id}`, patch);
    queryClient.setQueryData<Paginated<AcademicSession>>(QUERY_KEY, (old) =>
      old
        ? {
            ...old,
            items: old.items.map((s) =>
              s.id === saved.sessionId
                ? { ...s, terms: s.terms.map((t) => (t.id === saved.id ? saved : t)) }
                : s,
            ),
          }
        : old,
    );
    toast.success(`${saved.name} dates saved.`);
  }

  async function activate() {
    if (!activation) return;
    await apiClient.post(`/terms/${activation.term.id}/activate`);
    // Other sessions' statuses change too, and the portal header shows the active term.
    await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    router.refresh();
    setActivateOpen(false);
    toast.success(`${activation.term.name}, ${activation.session.name} is now the active term.`);
  }

  function openForm(session: AcademicSession | null) {
    setEditing(session);
    setFormOpen(true);
  }

  const addButton = (
    <Button onClick={() => openForm(null)}>
      <CalendarPlus aria-hidden="true" />
      Add session
    </Button>
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title="Sessions and terms"
        icon={<CalendarRange />}
        description="Set each term’s dates and choose the term teachers enter scores for."
        actions={sessions.length > 0 ? addButton : undefined}
        className="pb-1"
      />

      {sessions.length > 0 && !activeTerm ? (
        <Notice tone="warning" title="No term is active yet.">
          Teachers cannot enter scores until one is. Fill in a term’s dates, then choose Make
          active.
        </Notice>
      ) : null}

      {query.isError ? (
        <ErrorState
          title="Could not refresh the sessions."
          description={friendlyMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : null}

      {sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarRange />}
          title="No sessions yet."
          description="Add the current school year to start, e.g. 2026/2027."
          action={addButton}
        />
      ) : (
        sessions.map((session) => {
          const status = STATUS[session.status];
          return (
            <Card
              key={session.id}
              aria-labelledby={`session-${session.id}`}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
                <div className="grid gap-1">
                  <h2 id={`session-${session.id}`} className="flex items-center gap-2 text-h3">
                    {session.name}
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </h2>
                  <p className="text-small text-ink-600">
                    {formatDate(session.startDate)} to {formatDate(session.endDate)}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={() => openForm(session)}
                >
                  <Pencil aria-hidden="true" />
                  Edit<span className="sr-only"> {session.name}</span>
                </Button>
              </div>
              <ul className="divide-y divide-line">
                {session.terms
                  .toSorted((a, b) => a.number - b.number)
                  .map((term) => (
                    <TermRow
                      key={term.id}
                      session={session}
                      term={term}
                      onSave={(patch) => saveTerm(term, patch)}
                      onActivate={() => {
                        setActivation({ session, term });
                        setActivateOpen(true);
                      }}
                    />
                  ))}
              </ul>
            </Card>
          );
        })
      )}

      <SessionFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        session={editing}
        suggestedName={nextSessionName(sessions[0]?.name)}
        onSubmit={saveSession}
      />

      <ConfirmDialog
        open={activateOpen}
        onOpenChange={setActivateOpen}
        title={
          activation
            ? `Make ${activation.term.name}, ${activation.session.name} the active term?`
            : 'Make this the active term?'
        }
        description={
          activation ? (
            <>
              Teachers will enter scores for {activation.term.name} from now on.
              {activeTerm && activeTerm.id !== activation.term.id
                ? ` ${activeTerm.name} stops being active.`
                : null}{' '}
              Published results do not change.
            </>
          ) : null
        }
        confirmLabel="Make active"
        onConfirm={activate}
      />
    </div>
  );
}
