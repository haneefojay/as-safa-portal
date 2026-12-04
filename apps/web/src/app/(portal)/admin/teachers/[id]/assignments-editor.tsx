'use client';

import type { Teacher, TeachingAssignmentItems } from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CirclePlus } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Combobox } from '@/components/combobox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FormAlert } from '@/components/form-alert';
import { Notice } from '@/components/notice';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import type { ClassOffering } from '@/lib/assignment-grid';
import { activeAssignmentsQuery, classOfferingsQuery } from '@/lib/class-offerings';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName } from '@/lib/names';

type Assignment = Teacher['assignments'][number];

/**
 * FE-2.4 on the teacher profile: their classes this session, with End, and "Assign subjects":
 * one subject, then the classes that offer it (e.g. Chemistry → SS1, SS2, SS3).
 */
export function AssignmentsEditor({
  teacher,
  sessionId,
  onChanged,
}: {
  teacher: Teacher;
  sessionId: string | null;
  onChanged: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [assigning, setAssigning] = React.useState(false);
  const [ending, setEnding] = React.useState<Assignment | null>(null);
  const name = fullName(teacher);
  const left = teacher.status === 'LEFT';

  async function refresh() {
    await Promise.all([
      onChanged(),
      queryClient.invalidateQueries({ queryKey: ['teaching-assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['teachers'] }),
    ]);
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Classes this session</CardTitle>
          <CardDescription>
            {left
              ? 'Their classes ended when their access was revoked.'
              : sessionId
                ? 'They enter scores for these subjects only.'
                : 'Add a session and make a term active before assigning subjects.'}
          </CardDescription>
        </div>
        {left || !sessionId ? null : (
          <Button variant="secondary" onClick={() => setAssigning(true)}>
            <CirclePlus aria-hidden="true" />
            Assign subjects
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {teacher.classTeacherOf.length > 0 ? (
          <p className="text-body">
            Class teacher of{' '}
            {teacher.classTeacherOf.map((item, index) => (
              <React.Fragment key={item.classId}>
                {index > 0 ? ', ' : null}
                <Link
                  href={`/admin/academics/classes/${item.classId}?tab=teachers`}
                  className="font-semibold text-brand-600 hover:underline"
                >
                  {item.className}
                </Link>
              </React.Fragment>
            ))}
          </p>
        ) : null}
        {teacher.assignments.length > 0 ? (
          <ul className="divide-y divide-line rounded-md border border-line">
            {teacher.assignments.map((item) => (
              <li
                key={item.id}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3 py-1 pr-1 pl-4"
              >
                <Link
                  href={`/admin/academics/classes/${item.classId}?tab=teachers`}
                  className="font-semibold text-ink-900 hover:underline"
                >
                  {item.className}
                </Link>
                <span className="text-body text-ink-900">{item.subjectName}</span>
                {left ? null : (
                  <Button variant="ghost" size="sm" onClick={() => setEnding(item)}>
                    End
                    <span className="sr-only">
                      {' '}
                      {item.subjectName} in {item.className}
                    </span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-600">No subjects assigned this session.</p>
        )}
      </CardContent>

      {sessionId ? (
        <Dialog open={assigning} onOpenChange={setAssigning}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Assign subjects to {name}</DialogTitle>
              <DialogDescription>
                Choose a subject, then tick the classes {teacher.firstName} teaches it in.
              </DialogDescription>
            </DialogHeader>
            {assigning ? (
              <AssignForm
                teacher={teacher}
                sessionId={sessionId}
                onCancel={() => setAssigning(false)}
                onAssigned={async (message) => {
                  setAssigning(false);
                  toast.success(message);
                  await refresh();
                }}
              />
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}

      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => {
          if (!open) setEnding(null);
        }}
        destructive
        title={
          ending ? `End ${ending.subjectName} in ${ending.className}?` : 'End this assignment?'
        }
        description={`${name} can no longer enter its scores. Scores already entered stay.`}
        confirmLabel="End assignment"
        onConfirm={async () => {
          if (!ending) return;
          await apiClient.post(`/teaching-assignments/${ending.id}/end`);
          toast.success(`${name} no longer teaches ${ending.subjectName} in ${ending.className}.`);
          setEnding(null);
          await refresh();
        }}
      />
    </Card>
  );
}

/** Subjects offered by at least one class this session, by name. */
function subjectOptions(offerings: ClassOffering[]) {
  const names = new Map<string, string>();
  for (const offering of offerings) {
    for (const subject of offering.subjects) names.set(subject.subjectId, subject.name);
  }
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function AssignForm({
  teacher,
  sessionId,
  onCancel,
  onAssigned,
}: {
  teacher: Teacher;
  sessionId: string;
  onCancel: () => void;
  onAssigned: (message: string) => Promise<void>;
}) {
  const offerings = useQuery(classOfferingsQuery(sessionId));
  const [subjectId, setSubjectId] = React.useState<string | null>(null);
  const current = useQuery({
    ...activeAssignmentsQuery(sessionId, subjectId ?? undefined),
    enabled: subjectId !== null,
  });
  const [ticked, setTicked] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const subjectFieldId = React.useId();

  const options = subjectOptions(offerings.data ?? []);
  const subjectName = options.find((o) => o.value === subjectId)?.label ?? '';
  const classes = (offerings.data ?? [])
    .filter((o) => o.subjects.some((s) => s.subjectId === subjectId))
    .map((o) => o.schoolClass);
  const holder = new Map((current.data ?? []).map((a) => [a.classId, a]));
  const replacing = ticked
    .map((classId) => holder.get(classId))
    .filter((a) => a !== undefined && a.teacherId !== teacher.id);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!subjectId || ticked.length === 0) {
      setError(subjectId ? 'Tick at least one class.' : 'Choose a subject.');
      return;
    }
    // Send in school order, so an error's `items[i]` matches the list shown.
    const items = classes
      .filter((c) => ticked.includes(c.id))
      .map((c) => ({ classId: c.id, subjectId }));
    setSaving(true);
    setError(null);
    try {
      const result = await apiClient.post<TeachingAssignmentItems>('/teaching-assignments/bulk', {
        teacherId: teacher.id,
        sessionId,
        items,
        replace: replacing.length > 0,
      });
      await onAssigned(
        `${teacher.firstName} now teaches ${subjectName} in ${result.items.map((i) => i.className).join(', ')}.`,
      );
    } catch (caught) {
      setSaving(false);
      if (isApiError(caught) && caught.code === 'ASSIGNMENT_CONFLICT') {
        // Someone assigned one of these meanwhile: show who now, then the Admin decides.
        await current.refetch();
      }
      setError(
        isApiError(caught) && caught.details.length > 1
          ? `${caught.message} ${caught.details.map((d) => d.message).join(' ')}`
          : friendlyMessage(caught),
      );
    }
  }

  if (offerings.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading subjects" className="grid gap-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (offerings.isError) {
    return <FormAlert message={friendlyMessage(offerings.error)} />;
  }

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <FormAlert message={error} />
      <div className="grid gap-1.5">
        <Label htmlFor={subjectFieldId}>Subject</Label>
        <Combobox
          id={subjectFieldId}
          options={options}
          value={subjectId}
          onValueChange={(next) => {
            setSubjectId(next);
            setTicked([]);
            setError(null);
          }}
          placeholder="Choose a subject"
          searchPlaceholder="Search subjects"
          emptyText="No class offers a subject by that name this session."
        />
        {options.length === 0 ? (
          <p className="text-small text-ink-600">
            No class has subjects this session yet. Add them on each class’s page.
          </p>
        ) : null}
      </div>

      {subjectId ? (
        <fieldset className="grid gap-1">
          <legend className="mb-2 text-small font-semibold text-ink-600">
            Classes that offer {subjectName}
          </legend>
          {current.isPending ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            classes.map((schoolClass) => {
              const now = holder.get(schoolClass.id);
              const mine = now?.teacherId === teacher.id;
              const id = `assign-${schoolClass.id}`;
              return (
                <label
                  key={schoolClass.id}
                  htmlFor={id}
                  className="flex min-h-11 items-center gap-3 rounded-md px-1"
                >
                  <Checkbox
                    id={id}
                    checked={mine || ticked.includes(schoolClass.id)}
                    disabled={mine}
                    onCheckedChange={(checked) =>
                      setTicked((old) =>
                        checked === true
                          ? [...old, schoolClass.id]
                          : old.filter((other) => other !== schoolClass.id),
                      )
                    }
                  />
                  <span className="text-body text-ink-900">{schoolClass.name}</span>
                  <span className="text-small text-ink-600">
                    {mine
                      ? 'Already teaches it'
                      : now
                        ? `Taught by ${now.teacherName}`
                        : 'No teacher yet'}
                  </span>
                </label>
              );
            })
          )}
        </fieldset>
      ) : null}

      {replacing.length > 0 ? (
        <Notice tone="warning" title="This replaces the current teacher.">
          {replacing
            .map((a) => `${a!.teacherName} stops teaching ${subjectName} in ${a!.className}`)
            .join('. ')}
          . Scores already entered stay.
        </Notice>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {replacing.length > 0 ? 'Assign and replace' : 'Assign'}
        </Button>
      </DialogFooter>
    </form>
  );
}
