'use client';

import {
  type CreateClassRequest,
  MAX_PAGE_SIZE,
  type Paginated,
  type SchoolClass,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  CirclePlus,
  EllipsisVertical,
  EyeOff,
  Library,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { ClassFormDialog } from './class-form-dialog';
import { type OrderPatch, groupByLevel, moveWithinGroup, nextSortOrder } from './class-order';

const QUERY_KEY = ['classes', 'all'];

/**
 * FE-2.2: classes grouped by level, in order; add, edit, reorder, deactivate. The Super Admin
 * can also delete a class added by mistake that was never used (ADR-0025).
 */
export function ClassesManager({
  initial,
  canDelete = false,
}: {
  initial: Paginated<SchoolClass>;
  canDelete?: boolean;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<SchoolClass>>('/classes', {
        signal,
        query: { pageSize: MAX_PAGE_SIZE },
      }),
    initialData: initial,
  });
  const [showInactive, setShowInactive] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SchoolClass | null>(null);
  const [deactivating, setDeactivating] = React.useState<SchoolClass | null>(null);
  const [deactivateOpen, setDeactivateOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<SchoolClass | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [moving, setMoving] = React.useState<string | null>(null);
  const switchId = React.useId();

  const all = query.data.items;
  const inactiveCount = all.filter((item) => !item.isActive).length;
  const groups = groupByLevel(showInactive ? all : all.filter((item) => item.isActive));

  function refresh() {
    // Pickers elsewhere (student form, filters) list classes too.
    return queryClient.invalidateQueries({ queryKey: ['classes'] });
  }

  function patchLocal(patches: OrderPatch[]) {
    queryClient.setQueryData<Paginated<SchoolClass>>(QUERY_KEY, (old) =>
      old
        ? {
            ...old,
            items: old.items.map((item) => {
              const patch = patches.find((p) => p.id === item.id);
              return patch ? { ...item, sortOrder: patch.sortOrder } : item;
            }),
          }
        : old,
    );
  }

  async function move(group: SchoolClass[], index: number, direction: -1 | 1) {
    const patches = moveWithinGroup(group, index, direction);
    if (patches.length === 0) return;
    const before = patches.map((p) => ({
      id: p.id,
      sortOrder: group.find((item) => item.id === p.id)!.sortOrder,
    }));
    setMoving(group[index]!.id);
    patchLocal(patches);
    try {
      for (const patch of patches) {
        await apiClient.patch(`/classes/${patch.id}`, { sortOrder: patch.sortOrder });
      }
    } catch (error) {
      patchLocal(before);
      toast.error(`Could not move ${group[index]!.name}. ${friendlyMessage(error)}`);
    } finally {
      setMoving(null);
      void refresh();
    }
  }

  async function save(values: CreateClassRequest) {
    if (editing) {
      await apiClient.patch<SchoolClass>(`/classes/${editing.id}`, values);
      toast.success(`${values.name} saved.`);
    } else {
      await apiClient.post<SchoolClass>('/classes', values);
      toast.success(`${values.name} added.`);
    }
    setFormOpen(false);
    await refresh();
  }

  async function setActive(item: SchoolClass, isActive: boolean) {
    await apiClient.patch<SchoolClass>(`/classes/${item.id}`, { isActive });
    toast.success(isActive ? `${item.name} is active again.` : `${item.name} is deactivated.`);
    await refresh();
  }

  function openForm(item: SchoolClass | null) {
    setEditing(item);
    setFormOpen(true);
  }

  const addButton = (
    <Button onClick={() => openForm(null)}>
      <CirclePlus aria-hidden="true" />
      Add class
    </Button>
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title="Classes"
        icon={<Library />}
        description="In the order they appear in lists and in promotion. Open a class to set its subjects, students and teachers."
        actions={all.length > 0 ? addButton : undefined}
        className="pb-1"
      />

      {inactiveCount > 0 ? (
        <div className="flex items-center gap-3">
          <Switch id={switchId} checked={showInactive} onCheckedChange={setShowInactive} />
          <Label htmlFor={switchId} className="text-body font-normal text-ink-600">
            Show deactivated classes ({inactiveCount})
          </Label>
        </div>
      ) : null}

      {query.isError ? (
        <ErrorState
          title="Could not refresh the classes."
          description={friendlyMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : null}

      {all.length === 0 ? (
        <EmptyState
          icon={<Library />}
          title="No classes yet."
          description="Add each class from Nursery to SS3. Arms are separate classes, e.g. JSS1 A."
          action={addButton}
        />
      ) : (
        groups.map((group) => (
          <Card
            key={group.level}
            aria-labelledby={`level-${group.level}`}
            className="overflow-hidden"
          >
            <h2
              id={`level-${group.level}`}
              className="border-b border-line px-4 py-3 text-h3 sm:px-5"
            >
              {group.label}
            </h2>
            <ol className="divide-y divide-line">
              {group.classes.map((item, index) => (
                <li key={item.id} className="flex items-center gap-2 py-1.5 pr-2 pl-4 sm:pl-5">
                  <Link
                    href={`/admin/academics/classes/${item.id}`}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md font-semibold text-ink-900 hover:text-brand-700 hover:underline"
                  >
                    <span className="truncate">{item.name}</span>
                    {item.isActive ? null : <Badge>Deactivated</Badge>}
                  </Link>
                  <span className="hidden text-small text-ink-600 tabular-nums sm:inline">
                    Order {item.sortOrder}
                  </span>
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={index === 0 || moving !== null}
                      onClick={() => void move(group.classes, index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                      <span className="sr-only">Move {item.name} up</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={index === group.classes.length - 1 || moving !== null}
                      onClick={() => void move(group.classes, index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                      <span className="sr-only">Move {item.name} down</span>
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <EllipsisVertical aria-hidden="true" />
                          <span className="sr-only">Actions for {item.name}</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openForm(item)}>
                          <Pencil aria-hidden="true" />
                          Edit
                        </DropdownMenuItem>
                        {item.isActive ? (
                          <DropdownMenuItem
                            destructive
                            onSelect={() => {
                              setDeactivating(item);
                              setDeactivateOpen(true);
                            }}
                          >
                            <EyeOff aria-hidden="true" />
                            Deactivate
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onSelect={() =>
                              void setActive(item, true).catch((error: unknown) =>
                                toast.error(friendlyMessage(error)),
                              )
                            }
                          >
                            <RotateCcw aria-hidden="true" />
                            Reactivate
                          </DropdownMenuItem>
                        )}
                        {canDelete ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              destructive
                              onSelect={() => {
                                setDeleting(item);
                                setDeleteOpen(true);
                              }}
                            >
                              <Trash2 aria-hidden="true" />
                              Delete permanently
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        ))
      )}

      <ClassFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        schoolClass={editing}
        suggestedOrder={(level) => nextSortOrder(all, level)}
        onSubmit={save}
      />

      <ConfirmDialog
        open={deactivateOpen}
        onOpenChange={setDeactivateOpen}
        destructive
        title={`Deactivate ${deactivating?.name ?? 'this class'}?`}
        description="It disappears from pickers, so no new students or teachers can be added to it. Its students, results and history stay, and you can reactivate it later."
        confirmLabel="Deactivate class"
        onConfirm={async () => {
          if (!deactivating) return;
          await setActive(deactivating, false);
          setDeactivateOpen(false);
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        title={`Delete ${deleting?.name ?? 'this class'} permanently?`}
        description="Only for a class added by mistake. The class and its setup (subjects, subject groups and teachers) are removed for good. A class that has ever had students, published results or a promotion into it cannot be deleted: deactivate it instead."
        acknowledgement="I understand this cannot be undone."
        confirmLabel="Delete permanently"
        onConfirm={async () => {
          if (!deleting) return;
          await apiClient.delete(`/classes/${deleting.id}`);
          setDeleteOpen(false);
          toast.success(`${deleting.name} has been deleted.`);
          await refresh();
        }}
      />
    </div>
  );
}
