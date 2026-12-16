'use client';

import {
  type Department,
  type DepartmentRequest,
  MAX_PAGE_SIZE,
  type Paginated,
  departmentRequestSchema,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CirclePlus, Layers, Pencil, Trash2 } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { applyApiErrors } from '@/lib/form-errors';

const QUERY_KEY = ['departments'];

/**
 * FE-2.2: SS departments (Science, Business, Humanities). They label students; they do not set
 * subjects. One no student was ever placed in can be deleted (ADR-0025).
 */
export function DepartmentsManager({ initial }: { initial: Paginated<Department> }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<Department>>('/departments', {
        signal,
        query: { pageSize: MAX_PAGE_SIZE },
      }),
    initialData: initial,
  });
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Department | null>(null);
  const [deleting, setDeleting] = React.useState<Department | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const departments = query.data.items;

  async function save(values: DepartmentRequest) {
    if (editing) {
      await apiClient.patch<Department>(`/departments/${editing.id}`, values);
      toast.success(`Renamed to ${values.name}.`);
    } else {
      await apiClient.post<Department>('/departments', values);
      toast.success(`${values.name} added.`);
    }
    setOpen(false);
    await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  }

  function openForm(department: Department | null) {
    setEditing(department);
    setOpen(true);
  }

  const addButton = (
    <Button onClick={() => openForm(null)}>
      <CirclePlus aria-hidden="true" />
      Add department
    </Button>
  );

  return (
    <div className="grid max-w-3xl gap-5">
      <PageHeader
        title="Departments"
        icon={<Layers />}
        description="Senior Secondary students belong to a department. It is a label: it does not decide their subjects."
        actions={departments.length > 0 ? addButton : undefined}
        className="pb-1"
      />
      {query.isError ? (
        <ErrorState
          title="Could not refresh the departments."
          description={friendlyMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : null}
      {departments.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title="No departments yet."
          description="Add Science, Business and Humanities, or the names the school uses."
          action={addButton}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {departments.map((department) => (
              <li
                key={department.id}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 sm:px-5"
              >
                <span className="min-w-0 truncate font-semibold text-ink-900">
                  {department.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="rounded-full"
                    onClick={() => openForm(department)}
                  >
                    <Pencil aria-hidden="true" />
                    Rename<span className="sr-only"> {department.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setDeleting(department);
                      setDeleteOpen(true);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    <span className="sr-only">Delete {department.name}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        title={`Delete ${deleting?.name ?? 'this department'}?`}
        description="For a department added by mistake. It can be deleted only if no student has ever been placed in it; otherwise rename it."
        confirmLabel="Delete department"
        onConfirm={async () => {
          if (!deleting) return;
          await apiClient.delete(`/departments/${deleting.id}`);
          setDeleteOpen(false);
          toast.success(`${deleting.name} deleted.`);
          await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        }}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Rename ${editing.name}` : 'Add a department'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Students in it keep their department under the new name.'
                : 'Senior Secondary students can then be placed in it.'}
            </DialogDescription>
          </DialogHeader>
          {open ? (
            <DepartmentForm
              key={editing?.id ?? 'new'}
              department={editing}
              onSubmit={save}
              onCancel={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DepartmentForm({
  department,
  onSubmit,
  onCancel,
}: {
  department: Department | null;
  onSubmit: (values: DepartmentRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<DepartmentRequest>({
    resolver: zodResolver(departmentRequestSchema),
    defaultValues: { name: department?.name ?? '' },
    mode: 'onTouched',
  });

  async function submit(values: DepartmentRequest) {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      let focus = false;
      setFormError(
        applyApiErrors(error, ['name'] as const, (field, text) => {
          setError(field, { message: text });
          focus = true;
        }),
      );
      if (focus) setFocus('name');
    }
  }

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <FormAlert message={formError} />
      <FormField label="Name" error={errors.name?.message}>
        <FormControl>
          <Input autoComplete="off" autoCapitalize="words" {...register('name')} />
        </FormControl>
      </FormField>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {department ? 'Save name' : 'Add department'}
        </Button>
      </DialogFooter>
    </form>
  );
}
