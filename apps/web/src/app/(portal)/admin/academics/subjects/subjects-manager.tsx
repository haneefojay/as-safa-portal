'use client';

import {
  type CreateSubjectRequest,
  DEFAULT_PAGE_SIZE,
  type Paginated,
  type Subject,
} from '@asafa/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CirclePlus, EllipsisVertical, EyeOff, Pencil, RotateCcw } from 'lucide-react';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FilterSelect } from '@/components/filter-select';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { SearchInput } from '@/components/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { useListParams } from '@/lib/use-list-params';
import { SubjectForm } from './subject-form';

const FILTER_KEYS = ['q', 'status'] as const;
const STATUS_OPTIONS = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Deactivated' },
];

/** FE-2.2: the school's subject catalogue. Classes pick their subjects from it (FE-2.3). */
export function SubjectsManager() {
  const queryClient = useQueryClient();
  const { values, page, update } = useListParams(FILTER_KEYS);
  const filtered = Boolean(values.q || values.status);
  const query = useQuery({
    queryKey: ['subjects', 'catalogue', values, page],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<Subject>>('/subjects', {
        signal,
        query: { q: values.q, active: values.status, page, pageSize: DEFAULT_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Subject | null>(null);
  const [deactivating, setDeactivating] = React.useState<Subject | null>(null);
  const [deactivateOpen, setDeactivateOpen] = React.useState(false);

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: ['subjects'] });
  }

  async function save(input: CreateSubjectRequest) {
    if (editing) {
      await apiClient.patch<Subject>(`/subjects/${editing.id}`, input);
      toast.success(`${input.name} saved.`);
    } else {
      await apiClient.post<Subject>('/subjects', input);
      toast.success(`${input.name} added.`);
    }
    setFormOpen(false);
    await refresh();
  }

  async function setActive(subject: Subject, isActive: boolean) {
    await apiClient.patch<Subject>(`/subjects/${subject.id}`, { isActive });
    toast.success(
      isActive ? `${subject.name} is active again.` : `${subject.name} is deactivated.`,
    );
    await refresh();
  }

  function openForm(subject: Subject | null) {
    setEditing(subject);
    setFormOpen(true);
  }

  function rowActions(subject: Subject) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="shrink-0">
            <EllipsisVertical aria-hidden="true" />
            <span className="sr-only">Actions for {subject.name}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => openForm(subject)}>
            <Pencil aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          {subject.isActive ? (
            <DropdownMenuItem
              destructive
              onSelect={() => {
                setDeactivating(subject);
                setDeactivateOpen(true);
              }}
            >
              <EyeOff aria-hidden="true" />
              Deactivate
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() =>
                void setActive(subject, true).catch((error: unknown) =>
                  toast.error(friendlyMessage(error)),
                )
              }
            >
              <RotateCcw aria-hidden="true" />
              Reactivate
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const addButton = (
    <Button onClick={() => openForm(null)}>
      <CirclePlus aria-hidden="true" />
      Add subject
    </Button>
  );

  return (
    <div className="grid gap-4">
      <PageHeader
        title="Subjects"
        icon={<BookOpen />}
        description="The school’s subject list. Each class picks its subjects from here for each session."
        actions={addButton}
        className="pb-2"
      />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-end">
        <SearchInput
          label="Search by name or code"
          placeholder="Search subjects"
          value={values.q}
          onSearch={(q) => update({ q })}
        />
        <FilterSelect
          label="Status"
          allLabel="All subjects"
          value={values.status}
          onValueChange={(status) => update({ status })}
          options={STATUS_OPTIONS}
        />
      </div>

      {query.isPending ? (
        <Card aria-busy="true" aria-label="Loading subjects" className="grid gap-3 p-4">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-10 w-full" />
          ))}
        </Card>
      ) : query.isError ? (
        <ErrorState
          title="Could not load subjects."
          description={friendlyMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : query.data.items.length === 0 ? (
        filtered ? (
          <EmptyState
            title="No subjects match this search."
            action={
              <Button variant="secondary" onClick={() => update({ q: null, status: null })}>
                Clear search and filter
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<BookOpen />}
            title="No subjects yet."
            description="Add the subjects the school teaches, e.g. English Language, Mathematics."
            action={addButton}
          />
        )
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line" aria-label="Subjects">
              {query.data.items.map((subject) => (
                <li
                  key={subject.id}
                  className="flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4 sm:pl-5"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-semibold text-ink-900">{subject.name}</span>
                    {subject.code ? (
                      <span className="text-small text-ink-600">{subject.code}</span>
                    ) : null}
                    {subject.isActive ? null : <Badge>Deactivated</Badge>}
                  </div>
                  {rowActions(subject)}
                </li>
              ))}
            </ul>
          </Card>
          <Pagination
            page={query.data.page}
            pageSize={query.data.pageSize}
            total={query.data.total}
            noun="subjects"
            onPageChange={(next) => update({ page: next })}
          />
        </>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Add a subject'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'The new name shows wherever this subject appears.'
                : 'It joins the list classes pick from.'}
            </DialogDescription>
          </DialogHeader>
          {formOpen ? (
            <SubjectForm
              key={editing?.id ?? 'new'}
              subject={editing}
              submitLabel={editing ? 'Save subject' : 'Add subject'}
              onSubmit={save}
              onCancel={() => setFormOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deactivateOpen}
        onOpenChange={setDeactivateOpen}
        destructive
        title={`Deactivate ${deactivating?.name ?? 'this subject'}?`}
        description="It disappears from the list classes pick from. Classes that already offer it keep it, and its results stay. You can reactivate it later."
        confirmLabel="Deactivate subject"
        onConfirm={async () => {
          if (!deactivating) return;
          await setActive(deactivating, false);
          setDeactivateOpen(false);
        }}
      />
    </div>
  );
}
