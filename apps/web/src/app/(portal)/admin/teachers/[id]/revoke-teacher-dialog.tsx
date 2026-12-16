'use client';

import {
  type HandoverResponse,
  MAX_PAGE_SIZE,
  type Paginated,
  type Teacher,
  type TeacherListItem,
} from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { Combobox } from '@/components/combobox';
import { FormControl, FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName } from '@/lib/names';

type RevokeTeacherDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teacher: Teacher;
  /** Current session, for the handover; null when none is set (nothing to hand over). */
  sessionId: string | null;
  onRevoked: (teacher: Teacher, handedOverTo: string | null) => void;
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * FE-1.4 "Revoke access": the teacher's sessions end now and their assignments end. Their classes
 * can first be handed over to another teacher (BE-2.3). These are two API calls: if the handover
 * succeeds and the revoke fails, the dialog says so and "Try again" only retries the revoke.
 */
export function RevokeTeacherDialog({
  open,
  onOpenChange,
  teacher,
  sessionId,
  onRevoked,
}: RevokeTeacherDialogProps) {
  const name = fullName(teacher);
  const subjectCount = teacher.assignments.length;
  const classTeacherCount = teacher.classTeacherOf.length;
  const canHandOver = sessionId !== null && subjectCount + classTeacherCount > 0;

  const [toTeacherId, setToTeacherId] = React.useState<string | null>(null);
  const [handedOverTo, setHandedOverTo] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const others = useQuery({
    queryKey: ['teachers', 'active-options'],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<TeacherListItem>>('/teachers', {
        signal,
        query: { status: 'ACTIVE', pageSize: MAX_PAGE_SIZE },
      }),
    enabled: open && canHandOver,
  });
  const options = (others.data?.items ?? [])
    .filter((item) => item.id !== teacher.id)
    .map((item) => ({
      value: item.id,
      label: fullName(item),
      description: item.teacherNumber,
      keywords: [item.teacherNumber],
    }));
  const chosenName = options.find((option) => option.value === toTeacherId)?.label ?? null;

  function close(next: boolean) {
    if (pending) return;
    if (!next) {
      setToTeacherId(null);
      setError(null);
    }
    onOpenChange(next);
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    let handedOver = handedOverTo;
    try {
      if (toTeacherId && sessionId && !handedOver) {
        await apiClient.post<HandoverResponse>(`/teachers/${teacher.id}/handover`, {
          toTeacherId,
          sessionId,
        });
        handedOver = chosenName ?? 'the chosen teacher';
        setHandedOverTo(handedOver);
      }
      const revoked = await apiClient.post<Teacher>(`/teachers/${teacher.id}/revoke`);
      setHandedOverTo(null);
      setToTeacherId(null);
      onRevoked(revoked, handedOver);
    } catch (caught) {
      setError(
        handedOver
          ? `Their classes were handed over to ${handedOver}, but their access is not revoked yet. ${friendlyMessage(caught)}`
          : friendlyMessage(caught),
      );
    } finally {
      setPending(false);
    }
  }

  const label = handedOverTo
    ? 'Try revoking again'
    : toTeacherId
      ? 'Hand over and revoke'
      : 'Revoke access';

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent role="alertdialog">
        <DialogHeader>
          <DialogTitle>Revoke {name}&rsquo;s access?</DialogTitle>
          <DialogDescription>
            They are logged out at once and cannot log in again. Their classes for this session end.
            Their past work and history are kept. If you restore them later, their classes come back
            unless someone else has taken them.
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={(event) => void confirm(event)}>
          {canHandOver ? (
            <FormField
              label="Hand over their classes to"
              optional
              helper={[
                subjectCount > 0 ? plural(subjectCount, 'subject', 'subjects') : null,
                classTeacherCount > 0
                  ? `class teacher of ${teacher.classTeacherOf.map((item) => item.className).join(', ')}`
                  : null,
              ]
                .filter(Boolean)
                .join(', ')
                .replace(/^./, (first) => first.toUpperCase())
                .concat('. Leave empty to end them without a handover.')}
            >
              <FormControl>
                <Combobox
                  options={options}
                  value={toTeacherId}
                  onValueChange={setToTeacherId}
                  clearable
                  disabled={pending || handedOverTo !== null}
                  placeholder={others.isPending ? 'Loading teachers…' : 'Choose a teacher'}
                  searchPlaceholder="Search by name or Teacher ID"
                  emptyText="No active teacher matches."
                />
              </FormControl>
            </FormField>
          ) : null}

          {error ? (
            <p role="alert" className="text-small text-danger-700">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => close(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" loading={pending}>
              {label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
