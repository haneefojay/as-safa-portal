'use client';

import type { ClassSubject, ClassSubjectList, CreateSubjectRequest, Subject } from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, BookOpen, Copy, Plus, X } from 'lucide-react';
import * as React from 'react';
import { Combobox } from '@/components/combobox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { SubjectForm } from '../../subjects/subject-form';
import type { ClassContext } from './class-detail';
import { classQueries, pickerQueries } from './queries';
import { SaveBar } from '@/components/save-bar';

type Item = Pick<ClassSubject, 'subjectId' | 'name' | 'code' | 'isActive'>;

const sameOrder = (a: readonly Item[], b: readonly Item[]) =>
  a.length === b.length && a.every((item, i) => item.subjectId === b[i]!.subjectId);

/**
 * FE-2.3 Subjects tab: the class's subjects for the session, in report-card order. Non-SS: every
 * student offers all of them. SS: the subjects students choose from. Edited locally, saved at once.
 */
export function SubjectsTab({
  schoolClass,
  isSs,
  session,
  previousSession,
  onDirtyChange,
}: ClassContext) {
  const queryClient = useQueryClient();
  const options = classQueries.subjects(schoolClass.id, session.id);
  const query = useQuery(options);
  const catalogue = useQuery(pickerQueries.activeSubjects());
  const [draft, setDraft] = React.useState<Item[] | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [withResults, setWithResults] = React.useState<string[] | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);
  const [copying, setCopying] = React.useState(false);
  const addId = React.useId();

  const saved = query.data?.subjects ?? [];
  const items = draft ?? saved;
  const dirty = draft !== null && !sameOrder(draft, saved);
  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const chosen = new Set(items.map((item) => item.subjectId));
  const removed = saved.filter((item) => !chosen.has(item.subjectId));
  const addable = (catalogue.data ?? [])
    .filter((subject) => !chosen.has(subject.id))
    .map((subject) => ({
      value: subject.id,
      label: subject.name,
      keywords: subject.code ? [subject.code] : undefined,
    }));

  function edit(next: Item[]) {
    setDraft(next);
  }

  function add(subject: Pick<Subject, 'id' | 'name' | 'code' | 'isActive'>) {
    if (chosen.has(subject.id)) return;
    edit([
      ...items,
      { subjectId: subject.id, name: subject.name, code: subject.code, isActive: subject.isActive },
    ]);
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + direction, 0, item!);
    edit(next);
  }

  function afterChange(list: ClassSubjectList) {
    queryClient.setQueryData(options.queryKey, list);
    // Groups, choices and assignments follow the class's list (BE-2.2), as do student counts.
    for (const key of ['subject-groups', 'subject-matrix', 'class-students']) {
      void queryClient.invalidateQueries({ queryKey: [key, schoolClass.id] });
    }
    void queryClient.invalidateQueries({ queryKey: ['teaching-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['class-offerings', session.id] });
    setDraft(null);
  }

  async function save(force: boolean) {
    setSaving(true);
    try {
      const list = await apiClient.put<ClassSubjectList>(`/classes/${schoolClass.id}/subjects`, {
        sessionId: session.id,
        subjects: items.map((item, index) => ({ subjectId: item.subjectId, sortOrder: index + 1 })),
        force,
      });
      afterChange(list);
      setWithResults(null);
      toast.success(`${schoolClass.name} subjects for ${session.name} saved.`);
    } catch (error) {
      if (!force && isApiError(error) && error.code === 'SUBJECT_HAS_RESULTS') {
        setWithResults(error.details.map((detail) => detail.message));
      } else if (force) {
        throw error;
      } else {
        toast.error(friendlyMessage(error));
      }
    } finally {
      setSaving(false);
    }
  }

  async function copyFromPrevious() {
    if (!previousSession) return;
    setCopying(true);
    try {
      const before = saved.length;
      const list = await apiClient.post<ClassSubjectList>(
        `/classes/${schoolClass.id}/subjects/copy-from`,
        { fromSessionId: previousSession.id, toSessionId: session.id },
      );
      afterChange(list);
      const added = list.subjects.length - before;
      toast.success(
        added > 0
          ? `Added ${added} ${added === 1 ? 'subject' : 'subjects'} from ${previousSession.name}.`
          : `Nothing new to copy from ${previousSession.name}.`,
      );
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setCopying(false);
    }
  }

  async function createSubject(values: CreateSubjectRequest) {
    const subject = await apiClient.post<Subject>('/subjects', values);
    void queryClient.invalidateQueries({ queryKey: ['subjects'] });
    add(subject);
    setNewOpen(false);
    toast.success(`${subject.name} added to the subject list and to ${schoolClass.name}.`);
  }

  const copyButton = previousSession ? (
    <Button
      variant="secondary"
      onClick={() => void copyFromPrevious()}
      loading={copying}
      disabled={dirty}
      title={dirty ? 'Save or discard your changes first' : undefined}
    >
      <Copy aria-hidden="true" />
      Copy from {previousSession.name}
    </Button>
  ) : null;

  if (query.isPending) {
    return (
      <Card aria-busy="true" aria-label="Loading subjects" className="grid gap-3 p-4">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-10 w-full" />
        ))}
      </Card>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Could not load this class’s subjects."
        description={friendlyMessage(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="grid gap-4">
      <p className="max-w-prose text-body text-ink-600">
        {isSs
          ? `The subjects ${schoolClass.name} students choose from in ${session.name}. Tick each student’s subjects under Subject selection.`
          : `Every ${schoolClass.name} student offers all of these in ${session.name}, in this order on the report card.`}
      </p>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,22rem)_auto_auto] sm:items-center sm:justify-start">
        <Label htmlFor={addId} className="sr-only">
          Add a subject from the list
        </Label>
        <Combobox
          id={addId}
          options={addable}
          value={null}
          onValueChange={(id) => {
            const subject = catalogue.data?.find((s) => s.id === id);
            if (subject) add(subject);
          }}
          placeholder={catalogue.isPending ? 'Loading subjects…' : 'Add a subject from the list'}
          searchPlaceholder="Search subjects"
          emptyText="No subject by that name. Use Add a new subject."
          disabled={!catalogue.isSuccess}
        />
        <Button variant="secondary" onClick={() => setNewOpen(true)}>
          <Plus aria-hidden="true" />
          Add a new subject
        </Button>
        {items.length > 0 ? copyButton : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<BookOpen />}
          title={`No subjects for ${schoolClass.name} in ${session.name} yet.`}
          description={
            previousSession
              ? `Pick them from the list above, or copy last session’s.`
              : 'Pick them from the list above.'
          }
          action={copyButton}
        />
      ) : (
        <Card className="overflow-hidden">
          <ol className="divide-y divide-line" aria-label={`${schoolClass.name} subjects`}>
            {items.map((item, index) => (
              <li key={item.subjectId} className="flex items-center gap-3 py-1.5 pr-2 pl-4 sm:pl-5">
                <span className="w-6 shrink-0 text-right text-small text-ink-600 tabular-nums">
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span className="font-semibold text-ink-900">{item.name}</span>
                  {item.code ? <span className="text-small text-ink-600">{item.code}</span> : null}
                  {item.isActive ? null : <Badge>Deactivated</Badge>}
                </span>
                <span className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden="true" />
                    <span className="sr-only">Move {item.name} up</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" />
                    <span className="sr-only">Move {item.name} down</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => edit(items.filter((other) => other !== item))}
                  >
                    <X aria-hidden="true" />
                    <span className="sr-only">Remove {item.name}</span>
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {dirty ? (
        <SaveBar
          status={
            removed.length > 0
              ? `Unsaved changes. Removing ${removed.map((r) => r.name).join(', ')} also ends ${removed.length === 1 ? 'its' : 'their'} teaching assignment${isSs ? ', group place and students’ choices' : ''}.`
              : 'Unsaved changes'
          }
          saveLabel="Save subjects"
          saving={saving}
          onSave={() => void save(false)}
          onDiscard={() => setDraft(null)}
        />
      ) : null}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a new subject</DialogTitle>
            <DialogDescription>
              For a subject not in the school’s list yet. It joins the list and this class.
            </DialogDescription>
          </DialogHeader>
          {newOpen ? (
            <SubjectForm
              subject={null}
              submitLabel="Add subject"
              onSubmit={createSubject}
              onCancel={() => setNewOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={withResults !== null}
        onOpenChange={(open) => {
          if (!open) setWithResults(null);
        }}
        destructive
        title={`Remove subjects that already have scores?`}
        description={
          <>
            {withResults?.join(', ')} already {withResults?.length === 1 ? 'has' : 'have'} scores in{' '}
            {schoolClass.name} for {session.name}. Removing{' '}
            {withResults?.length === 1 ? 'it' : 'them'} deletes those scores. The audit log keeps a
            record.
          </>
        }
        acknowledgement="I understand these scores will be deleted."
        confirmLabel="Remove and delete scores"
        onConfirm={() => save(true)}
      />
    </div>
  );
}
