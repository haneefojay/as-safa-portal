'use client';

import { type SubjectGroup, createSubjectGroupRequestSchema } from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CirclePlus, Group, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import type { ClassContext } from './class-detail';
import { classQueries } from './queries';

/**
 * FE-2.3 Subject groups (SS only): choose-one sets, e.g. Agricultural Science or Fishery. A
 * student may take at most one subject from each group (Q3).
 */
export function SubjectGroupsTab({ schoolClass, session }: ClassContext) {
  const queryClient = useQueryClient();
  const groups = useQuery(classQueries.groups(schoolClass.id, session.id));
  const subjects = useQuery(classQueries.subjects(schoolClass.id, session.id));
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SubjectGroup | null>(null);
  const [deleting, setDeleting] = React.useState<SubjectGroup | null>(null);

  async function refresh() {
    // Group membership shows on the Subjects list and shapes the matrix.
    await Promise.all(
      ['subject-groups', 'class-subjects', 'subject-matrix'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, schoolClass.id] }),
      ),
    );
  }

  function openForm(group: SubjectGroup | null) {
    setEditing(group);
    setFormOpen(true);
  }

  if (groups.isPending || subjects.isPending) {
    return (
      <Card aria-busy="true" aria-label="Loading subject groups" className="grid gap-3 p-4">
        {[0, 1].map((row) => (
          <Skeleton key={row} className="h-14 w-full" />
        ))}
      </Card>
    );
  }
  if (groups.isError || subjects.isError) {
    return (
      <ErrorState
        title="Could not load the subject groups."
        description={friendlyMessage(groups.error ?? subjects.error)}
        onRetry={() => {
          void groups.refetch();
          void subjects.refetch();
        }}
      />
    );
  }

  const classSubjects = subjects.data.subjects;
  const items = groups.data.items;
  const addButton = (
    <Button variant="secondary" onClick={() => openForm(null)} disabled={classSubjects.length < 2}>
      <CirclePlus aria-hidden="true" />
      Add a group
    </Button>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-body text-ink-600">
          A student takes at most one subject from each group. The Subject selection tab warns about
          students with none.
        </p>
        {items.length > 0 ? addButton : null}
      </div>

      {classSubjects.length < 2 ? (
        <EmptyState
          icon={<Group />}
          title={`Add ${schoolClass.name}’s subjects first.`}
          description="A group is made from two or more of the class’s subjects."
          action={
            <Button asChild variant="secondary">
              <Link href={`?tab=subjects&sessionId=${session.id}`}>Go to Subjects</Link>
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Group />}
          title="No choose-one groups."
          description="Add one when students must pick one subject from a set, e.g. Agricultural Science or Fishery."
          action={addButton}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {items.map((group) => (
              <li
                key={group.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div className="grid min-w-0 gap-1.5">
                  <p className="font-semibold text-ink-900">{group.name}</p>
                  <ul className="flex flex-wrap gap-1.5" aria-label={`${group.name} subjects`}>
                    {group.subjects.map((subject) => (
                      <li key={subject.id}>
                        <Badge tone="brand">{subject.name}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => openForm(group)}>
                    <Pencil aria-hidden="true" />
                    Edit<span className="sr-only"> {group.name}</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setDeleting(group)}>
                    <Trash2 aria-hidden="true" />
                    Delete<span className="sr-only"> {group.name}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'Add a choose-one group'}</DialogTitle>
            <DialogDescription>
              Tick two or more of {schoolClass.name}’s subjects. A subject can be in one group only.
            </DialogDescription>
          </DialogHeader>
          {formOpen ? (
            <GroupForm
              key={editing?.id ?? 'new'}
              group={editing}
              subjects={classSubjects}
              groupNames={new Map(items.map((g) => [g.id, g.name]))}
              onCancel={() => setFormOpen(false)}
              onSubmit={async (values) => {
                if (editing) {
                  await apiClient.patch(`/subject-groups/${editing.id}`, values);
                } else {
                  await apiClient.post(`/classes/${schoolClass.id}/subject-groups`, {
                    ...values,
                    sessionId: session.id,
                  });
                }
                setFormOpen(false);
                toast.success(`${values.name} saved.`);
                await refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        destructive
        title={`Delete the group ${deleting?.name ?? ''}?`}
        description="Its subjects stay in the class, and students keep the subjects they have. Students could then take more than one of them."
        confirmLabel="Delete group"
        onConfirm={async () => {
          if (!deleting) return;
          await apiClient.delete(`/subject-groups/${deleting.id}`);
          toast.success(`${deleting.name} deleted.`);
          setDeleting(null);
          await refresh();
        }}
      />
    </div>
  );
}

type GroupValues = { name: string; subjectIds: string[] };

function GroupForm({
  group,
  subjects,
  groupNames,
  onSubmit,
  onCancel,
}: {
  group: SubjectGroup | null;
  subjects: { subjectId: string; name: string; groupId: string | null }[];
  groupNames: Map<string, string>;
  onSubmit: (values: GroupValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = React.useState(group?.name ?? '');
  const [chosen, setChosen] = React.useState<string[]>(group?.subjects.map((s) => s.id) ?? []);
  const [errors, setErrors] = React.useState<{ name?: string; subjectIds?: string; form?: string }>(
    {},
  );
  const [saving, setSaving] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // The same schema the API uses, without the session (added by the caller).
    const parsed = createSubjectGroupRequestSchema
      .pick({ name: true, subjectIds: true })
      .safeParse({ name, subjectIds: chosen });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] === 'name' ? 'name' : 'subjectIds';
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await onSubmit(parsed.data);
    } catch (error) {
      setErrors({ form: friendlyMessage(error) });
      setSaving(false);
    }
  }

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <FormAlert message={errors.form ?? null} />
      <FormField label="Name" helper="e.g. Agric/Fishery." error={errors.name}>
        <FormControl>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </FormControl>
      </FormField>
      <fieldset
        className="grid gap-1"
        aria-describedby={errors.subjectIds ? 'group-subjects-error' : undefined}
      >
        <legend className="mb-2 text-small font-semibold text-ink-600">Subjects</legend>
        {subjects.map((subject) => {
          const elsewhere =
            subject.groupId !== null && subject.groupId !== (group?.id ?? null)
              ? groupNames.get(subject.groupId)
              : undefined;
          const id = `group-subject-${subject.subjectId}`;
          return (
            <label
              key={subject.subjectId}
              htmlFor={id}
              className="flex min-h-11 items-center gap-3 rounded-md px-1 has-[button:disabled]:opacity-60"
            >
              <Checkbox
                id={id}
                checked={chosen.includes(subject.subjectId)}
                disabled={elsewhere !== undefined}
                onCheckedChange={(checked) =>
                  setChosen((old) =>
                    checked === true
                      ? [...old, subject.subjectId]
                      : old.filter((other) => other !== subject.subjectId),
                  )
                }
              />
              <span className="text-body text-ink-900">
                {subject.name}
                {elsewhere ? (
                  <span className="ml-2 text-small text-ink-600">In {elsewhere}</span>
                ) : null}
              </span>
            </label>
          );
        })}
        {errors.subjectIds ? (
          <p id="group-subjects-error" className="text-small text-danger-600">
            {errors.subjectIds}
          </p>
        ) : null}
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {group ? 'Save group' : 'Add group'}
        </Button>
      </DialogFooter>
    </form>
  );
}
