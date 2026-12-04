'use client';

import type {
  ClassSubject,
  SetClassTeacherResponse,
  TeacherListItem,
  TeachingAssignment,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import * as React from 'react';
import { Combobox, type ComboboxOption } from '@/components/combobox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ErrorState } from '@/components/error-state';
import { Notice } from '@/components/notice';
import { Card, CardDescription, CardLabel } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import type { ClassContext } from './class-detail';
import { classQueries, pickerQueries } from './queries';

const teacherName = (teacher: Pick<TeacherListItem, 'firstName' | 'lastName'>) =>
  `${teacher.firstName} ${teacher.lastName}`;

/** A pending change that needs a yes first: replacing or ending someone's assignment. */
type Pending =
  | { kind: 'replace'; subject: ClassSubject; teacherId: string; message: string }
  | { kind: 'end'; subject: ClassSubject; assignment: TeachingAssignment }
  | null;

/** FE-2.3 Teachers tab: the class teacher, and who teaches each of the class's subjects. */
export function TeachersTab({ schoolClass, session }: ClassContext) {
  const queryClient = useQueryClient();
  const subjects = useQuery(classQueries.subjects(schoolClass.id, session.id));
  const assignments = useQuery(classQueries.assignments(schoolClass.id, session.id));
  const classTeacherOptions = classQueries.classTeacher(schoolClass.id, session.id);
  const classTeacher = useQuery(classTeacherOptions);
  const teachers = useQuery(pickerQueries.activeTeachers());
  const [busy, setBusy] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<Pending>(null);
  const classTeacherId = React.useId();

  const bySubject = new Map(
    (assignments.data ?? []).map((assignment) => [assignment.subjectId, assignment]),
  );
  const options: ComboboxOption[] = (teachers.data ?? []).map((teacher) => ({
    value: teacher.id,
    label: teacherName(teacher),
    description: teacher.teacherNumber,
    keywords: [teacher.teacherNumber],
  }));
  // Someone who has since left still shows against the subjects they held.
  const withCurrent = (teacherId: string | null, name: string | null): ComboboxOption[] =>
    teacherId && name && !options.some((o) => o.value === teacherId)
      ? [{ value: teacherId, label: name }, ...options]
      : options;

  function refreshAssignments() {
    // The teacher's profile and the overview grid read the same assignments.
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['teaching-assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['teachers'] }),
    ]);
  }

  async function setClassTeacher(teacherId: string | null) {
    setBusy('class-teacher');
    try {
      const result = await apiClient.put<SetClassTeacherResponse>(
        `/classes/${schoolClass.id}/class-teacher`,
        { teacherId, sessionId: session.id },
      );
      queryClient.setQueryData(classTeacherOptions.queryKey, result);
      toast.success(
        result.classTeacher
          ? `${result.classTeacher.teacherName} is now ${schoolClass.name}’s class teacher.`
          : `${schoolClass.name} has no class teacher now.`,
      );
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function assign(subject: ClassSubject, teacherId: string, replace: boolean) {
    setBusy(subject.subjectId);
    try {
      const created = await apiClient.post<TeachingAssignment>('/teaching-assignments', {
        teacherId,
        classId: schoolClass.id,
        subjectId: subject.subjectId,
        sessionId: session.id,
        replace,
      });
      await refreshAssignments();
      toast.success(`${created.teacherName} now teaches ${subject.name} in ${schoolClass.name}.`);
    } catch (error) {
      // Someone else assigned the slot meanwhile: the API names them; ask before replacing.
      if (!replace && isApiError(error) && error.code === 'ASSIGNMENT_CONFLICT') {
        setPending({ kind: 'replace', subject, teacherId, message: error.message });
        await refreshAssignments();
      } else if (replace) {
        throw error;
      } else {
        toast.error(friendlyMessage(error));
      }
    } finally {
      setBusy(null);
    }
  }

  function choose(subject: ClassSubject, teacherId: string | null) {
    const current = bySubject.get(subject.subjectId);
    if (teacherId === null) {
      if (current) setPending({ kind: 'end', subject, assignment: current });
      return;
    }
    if (current?.teacherId === teacherId) return;
    if (current) {
      const next = options.find((o) => o.value === teacherId)?.label ?? 'the new teacher';
      setPending({
        kind: 'replace',
        subject,
        teacherId,
        message: `${current.teacherName} teaches ${subject.name} in ${schoolClass.name} now. ${next} takes over, and ${current.teacherName} can no longer enter its scores.`,
      });
      return;
    }
    void assign(subject, teacherId, false);
  }

  const loading = subjects.isPending || assignments.isPending || classTeacher.isPending;
  const error = subjects.error ?? assignments.error ?? classTeacher.error;
  if (loading) {
    return (
      <Card aria-busy="true" aria-label="Loading teachers" className="grid gap-3 p-4">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </Card>
    );
  }
  if (error) {
    return (
      <ErrorState
        title="Could not load this class’s teachers."
        description={friendlyMessage(error)}
        onRetry={() => {
          void subjects.refetch();
          void assignments.refetch();
          void classTeacher.refetch();
        }}
      />
    );
  }

  const classSubjects = subjects.data?.subjects ?? [];
  const gaps = classSubjects.filter((subject) => !bySubject.has(subject.subjectId)).length;
  const current = classTeacher.data?.classTeacher ?? null;

  return (
    <div className="grid gap-5">
      <Card className="grid gap-3 p-4 sm:p-5">
        <div>
          <CardLabel>Class teacher</CardLabel>
          <CardDescription>Writes the class teacher’s comment on each report card.</CardDescription>
        </div>
        <Label htmlFor={classTeacherId} className="sr-only">
          Class teacher of {schoolClass.name}
        </Label>
        <Combobox
          id={classTeacherId}
          className="sm:max-w-sm"
          options={withCurrent(current?.teacherId ?? null, current?.teacherName ?? null)}
          value={current?.teacherId ?? null}
          onValueChange={(teacherId) => void setClassTeacher(teacherId)}
          placeholder="Choose a teacher"
          searchPlaceholder="Search by name or Teacher ID"
          emptyText="No active teacher by that name."
          clearable
          disabled={busy === 'class-teacher' || !teachers.isSuccess}
        />
      </Card>

      {gaps > 0 && classSubjects.length > 0 ? (
        <Notice
          tone="warning"
          title={`${gaps} of ${classSubjects.length} subjects have no teacher.`}
        >
          Nobody can enter scores for them until a teacher is assigned.
        </Notice>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-line px-4 py-3 sm:px-5">
          <CardLabel>Subject teachers</CardLabel>
          <CardDescription>
            One teacher per subject. They enter its scores for this class.
          </CardDescription>
        </div>
        {classSubjects.length === 0 ? (
          <p className="px-4 py-5 text-body text-ink-600 sm:px-5">
            {schoolClass.name} has no subjects in {session.name} yet.{' '}
            <Link
              href={`?tab=subjects&sessionId=${session.id}`}
              className="font-semibold text-brand-600 underline"
            >
              Add its subjects
            </Link>{' '}
            first.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {classSubjects.map((subject) => {
              const assignment = bySubject.get(subject.subjectId);
              const id = `teacher-${subject.subjectId}`;
              return (
                <li
                  key={subject.subjectId}
                  className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_20rem] sm:items-center sm:px-5"
                >
                  <Label htmlFor={id} className="text-body font-semibold text-ink-900">
                    {subject.name}
                    {assignment ? null : (
                      <span className="ml-2 text-small font-normal text-warning-600">
                        No teacher
                      </span>
                    )}
                  </Label>
                  <Combobox
                    id={id}
                    options={withCurrent(
                      assignment?.teacherId ?? null,
                      assignment?.teacherName ?? null,
                    )}
                    value={assignment?.teacherId ?? null}
                    onValueChange={(teacherId) => choose(subject, teacherId)}
                    placeholder="Assign a teacher"
                    searchPlaceholder="Search by name or Teacher ID"
                    emptyText="No active teacher by that name."
                    clearable
                    disabled={busy === subject.subjectId || !teachers.isSuccess}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={pending?.kind === 'replace'}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending ? `Replace the ${pending.subject.name} teacher?` : 'Replace the teacher?'}
        description={pending?.kind === 'replace' ? pending.message : null}
        confirmLabel="Replace teacher"
        onConfirm={async () => {
          if (pending?.kind !== 'replace') return;
          await assign(pending.subject, pending.teacherId, true);
          setPending(null);
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'end'}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        destructive
        title={
          pending?.kind === 'end'
            ? `End ${pending.assignment.teacherName}’s ${pending.subject.name} in ${schoolClass.name}?`
            : 'End this assignment?'
        }
        description="They can no longer enter its scores. Scores already entered stay."
        confirmLabel="End assignment"
        onConfirm={async () => {
          if (pending?.kind !== 'end') return;
          await apiClient.post(`/teaching-assignments/${pending.assignment.id}/end`);
          await refreshAssignments();
          toast.success(
            `${pending.assignment.teacherName} no longer teaches ${pending.subject.name} here.`,
          );
          setPending(null);
        }}
      />
    </div>
  );
}
