'use client';

import {
  type Publication,
  type PublishReadyResponse,
  type PublishRequest,
  type PublishSmsPreview,
  unpublishRequestSchema,
} from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { Button } from '@/components/ui/button';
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
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { newIdempotencyKey } from '@/lib/idempotency';

const REASON_MIN = 10;

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The "Text parents" checkbox and what it will do. */
function NotifyParents({
  id,
  checked,
  onChange,
  disabled = false,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-line p-3">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-detail`}
        onCheckedChange={(state) => onChange(state === true)}
      />
      <div className="grid min-w-0 gap-1">
        <Label htmlFor={id}>Text parents a link to the results</Label>
        <div id={`${id}-detail`} className="grid gap-2 text-small text-ink-600">
          {children}
        </div>
      </div>
    </div>
  );
}

export const publishSmsPreviewKey = (classId: string, termId: string) =>
  ['publish-sms-preview', classId, termId] as const;

/** "1 student’s" or "3 students’". */
function possessive(count: number): string {
  return count === 1 ? '1 student’s' : `${count} students’`;
}

/** "7 texts, about 7 SMS units". */
function costLine(preview: PublishSmsPreview): string {
  return `${plural(preview.recipients, 'text')}, about ${plural(preview.estimatedUnits, 'SMS unit')}`;
}

/**
 * What the next publish would text, from BE-6.3's preview (ADR-0020). First publish: one text
 * per student. Republish: only students whose results changed, grouped by reason, plus students
 * never texted for this class and term.
 */
function PreviewDetail({ preview, republish }: { preview: PublishSmsPreview; republish: boolean }) {
  const changed = preview.changedStudents;
  const results = changed.filter((s) => s.reason === 'RESULTS').length;
  const positions = changed.filter((s) => s.reason === 'POSITION').length;
  const groups = [
    results > 0 ? `${possessive(results)} scores or comments changed` : null,
    positions > 0
      ? positions === 1
        ? '1 student’s position changed because of that'
        : `${positions} students’ positions changed because of that`
      : null,
    republish && preview.firstTime > 0
      ? `${plural(preview.firstTime, 'student')} ${preview.firstTime === 1 ? 'has' : 'have'} not had a results text yet`
      : null,
  ].filter((group): group is string => group !== null);

  return (
    <>
      <p className="text-ink-900">
        {republish
          ? `${costLine(preview)}: ${groups.join('; ')}.`
          : `${costLine(preview)}, one to each student’s parent.`}
      </p>
      {republish && changed.length > 0 ? (
        <ul className="grid max-h-32 gap-0.5 overflow-y-auto rounded-md bg-subtle p-2">
          {changed.map((student) => (
            <li key={student.enrollmentId} className="flex justify-between gap-3">
              <span className="truncate text-ink-900">{student.name}</span>
              <span className="shrink-0">
                {student.reason === 'RESULTS' ? 'Scores or comments' : 'Position'}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p>
        <span className="font-semibold text-ink-900">The text: </span>
        <span className="break-words">{preview.sampleMessage}</span>
      </p>
      {preview.warnings.map((warning) => (
        <p key={warning} className="text-warning-600">
          {warning}
        </p>
      ))}
      {preview.skipped.length > 0 ? (
        <p className="text-warning-600">
          No text for {preview.skipped.map((s) => s.name).join(', ')}: the parent phone number is
          not a valid mobile number. Correct it on the student’s profile.
        </p>
      ) : null}
    </>
  );
}

function ReasonField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint: string;
}) {
  const short = value.trim().length > 0 && value.trim().length < REASON_MIN;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={3}
        value={value}
        maxLength={500}
        aria-invalid={short ? true : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p
        id={`${id}-hint`}
        className={short ? 'text-small text-danger-600' : 'text-small text-ink-600'}
      >
        {short ? `At least ${REASON_MIN} characters.` : hint}
      </p>
    </div>
  );
}

export type PublishClassDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classId: string;
  className: string;
  termId: string;
  termName: string;
  students: number;
  /**
   * Published before (version ≥ 1). ADR-0020: only students whose results changed (and students
   * never texted) are texted; "Text parents" is ticked when there is at least one.
   */
  republish: boolean;
  onPublished: (publication: Publication) => void;
};

type IncompleteItem = { id: string; message: string };

/**
 * FE-4.4 publish: states the consequence with real numbers, asks for the class name, and offers
 * "Publish anyway" with a reason when the API reports missing items (409 RESULTS_INCOMPLETE).
 * One idempotency key per attempt, made when the dialog opens and reused on retry.
 */
export function PublishClassDialog(props: PublishClassDialogProps) {
  const [pending, setPending] = React.useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !pending && props.onOpenChange(next)}>
      <DialogContent role="alertdialog" className="max-h-[90dvh] overflow-y-auto">
        {/* Mounted per opening, so every opening starts fresh with a new idempotency key. */}
        <PublishClassBody {...props} pending={pending} setPending={setPending} />
      </DialogContent>
    </Dialog>
  );
}

function PublishClassBody({
  onOpenChange,
  classId,
  className,
  termId,
  termName,
  students,
  republish,
  onPublished,
  pending,
  setPending,
}: PublishClassDialogProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const [typed, setTyped] = React.useState('');
  // null until the Admin changes it: the default follows the preview (ADR-0020).
  const [notifyChoice, setNotifyChoice] = React.useState<boolean | null>(null);
  const preview = useQuery({
    queryKey: publishSmsPreviewKey(classId, termId),
    queryFn: ({ signal }) =>
      apiClient.get<PublishSmsPreview>(
        `/classes/${classId}/terms/${termId}/publication/sms-preview`,
        { signal },
      ),
    staleTime: 0,
  });
  const recipients = preview.data?.recipients;
  const nobody = recipients === 0;
  // First publish: ticked (every parent). Republish: ticked once the preview finds recipients.
  const notify = nobody ? false : (notifyChoice ?? (!republish || (recipients ?? 0) > 0));
  const [incomplete, setIncomplete] = React.useState<IncompleteItem[] | null>(null);
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [normalKey] = React.useState(newIdempotencyKey);
  const forceKey = React.useRef<string | null>(null);
  const ids = { typed: React.useId(), notify: React.useId(), reason: React.useId() };

  const forcing = incomplete !== null;
  const typedOk = typed.trim().toLowerCase() === className.trim().toLowerCase();
  const reasonOk = reason.trim().length >= REASON_MIN;
  const canSubmit = forcing ? reasonOk : typedOk;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSubmit) return;
    setPending(true);
    setError(null);
    const body: PublishRequest = forcing
      ? { force: true, forceReason: reason.trim(), notifyParents: notify }
      : { force: false, notifyParents: notify };
    const key = forcing ? (forceKey.current ??= newIdempotencyKey()) : normalKey;
    try {
      const publication = await apiClient.post<Publication>(
        `/classes/${classId}/terms/${termId}/publish`,
        body,
        { headers: { 'Idempotency-Key': key } },
      );
      onPublished(publication);
      onOpenChange(false);
    } catch (caught) {
      const blockers = isApiError(caught)
        ? caught.details.filter((detail) => detail.path[0] === 'blockers')
        : [];
      if (blockers.length > 0) {
        // Class-level gaps (days opened, signatures): publishing anyway cannot skip them.
        setError(`Cannot publish yet. ${blockers.map((b) => b.message).join(' ')}`);
      } else if (
        isApiError(caught) &&
        caught.code === 'RESULTS_INCOMPLETE' &&
        caught.details.length > 0
      ) {
        setIncomplete(
          caught.details.map((detail) => ({
            id: String(detail.path[1] ?? detail.message),
            message: detail.message,
          })),
        );
        forceKey.current = newIdempotencyKey();
        setError(null);
      } else {
        setError(friendlyMessage(caught));
      }
    } finally {
      setPending(false);
    }
  }

  const title = forcing
    ? `${plural(incomplete.length, 'student')} in ${className} ${incomplete.length === 1 ? 'has' : 'have'} missing items`
    : `${republish ? 'Republish' : 'Publish'} ${className} ${termName} results`;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription asChild>
          <div className="grid gap-2">
            {forcing ? (
              <p>
                Their report cards will print a dash where a score, comment, attendance or rating is
                missing. Finish them first if you can; publish anyway only if they cannot be
                completed.
              </p>
            ) : (
              <p>
                {plural(students, 'student')}. Students can see their report cards straight away,
                and the scores are locked until you unpublish.
              </p>
            )}
          </div>
        </DialogDescription>
      </DialogHeader>

      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        {forcing ? (
          <>
            <ul className="grid max-h-48 gap-1.5 overflow-y-auto rounded-md border border-line bg-subtle p-3 text-small">
              {incomplete.map((item) => (
                <li key={item.id}>{item.message}</li>
              ))}
            </ul>
            <ReasonField
              id={ids.reason}
              label="Why publish with missing items?"
              value={reason}
              onChange={setReason}
              hint="Saved in the audit log, for example: Student was ill for the exam."
            />
          </>
        ) : (
          <div className="grid gap-1.5">
            <Label htmlFor={ids.typed}>
              Type <span className="font-bold">{className}</span> to confirm
            </Label>
            <Input
              id={ids.typed}
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        )}

        <NotifyParents
          id={ids.notify}
          checked={notify}
          onChange={setNotifyChoice}
          disabled={nobody}
        >
          {preview.isPending ? (
            <>
              <span className="sr-only">Working out who gets a text.</span>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </>
          ) : preview.isError ? (
            <p>
              Could not work out the texts.{' '}
              <button
                type="button"
                className="font-semibold text-brand-600 underline underline-offset-4"
                onClick={() => void preview.refetch()}
              >
                Try again
              </button>
            </p>
          ) : nobody ? (
            <p>No student’s results changed, so no texts will be sent.</p>
          ) : (
            <PreviewDetail preview={preview.data} republish={republish} />
          )}
        </NotifyParents>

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
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit} loading={pending}>
            {forcing ? 'Publish anyway' : 'Publish results'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/**
 * FE-4.4 unpublish (destructive): a reason is required (≥ 10 characters, shared schema) and the
 * dialog says what changes for parents, students and teachers.
 */
type UnpublishDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classId: string;
  className: string;
  termId: string;
  termName: string;
  onUnpublished: (publication: Publication) => void;
};

export function UnpublishDialog(props: UnpublishDialogProps) {
  const [pending, setPending] = React.useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !pending && props.onOpenChange(next)}>
      <DialogContent role="alertdialog">
        <UnpublishBody {...props} pending={pending} setPending={setPending} />
      </DialogContent>
    </Dialog>
  );
}

function UnpublishBody({
  onOpenChange,
  classId,
  className,
  termId,
  termName,
  onUnpublished,
  pending,
  setPending,
}: UnpublishDialogProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();

  const valid = unpublishRequestSchema.safeParse({ reason }).success;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !valid) return;
    setPending(true);
    setError(null);
    try {
      const publication = await apiClient.post<Publication>(
        `/classes/${classId}/terms/${termId}/unpublish`,
        { reason: reason.trim() },
      );
      onUnpublished(publication);
      onOpenChange(false);
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Unpublish {className} {termName} results?
        </DialogTitle>
        <DialogDescription asChild>
          <ul className="grid list-disc gap-1 pl-5">
            <li>Students see “Results not available” and parent links stop working.</li>
            <li>Teachers can change scores and comments again.</li>
            <li>The published report cards are kept in the history.</li>
          </ul>
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        <ReasonField
          id={id}
          label="Reason"
          value={reason}
          onChange={setReason}
          hint="Saved in the audit log, for example: Wrong Mathematics exam score for one student."
        />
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
            onClick={() => onOpenChange(false)}
          >
            Keep published
          </Button>
          <Button type="submit" variant="destructive" disabled={!valid} loading={pending}>
            Unpublish results
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/**
 * FE-4.3 "Publish all ready classes": lists the classes and the number of students, runs the same
 * per-class publish on the server (Q10) and reports each class's outcome.
 */
type PublishReadyDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  termId: string;
  termName: string;
  classes: { classId: string; className: string; students: number }[];
  onDone: (result: PublishReadyResponse) => void;
};

export function PublishReadyDialog(props: PublishReadyDialogProps) {
  const [pending, setPending] = React.useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !pending && props.onOpenChange(next)}>
      <DialogContent role="alertdialog" className="max-h-[90dvh] overflow-y-auto">
        <PublishReadyBody {...props} pending={pending} setPending={setPending} />
      </DialogContent>
    </Dialog>
  );
}

function PublishReadyBody({
  onOpenChange,
  termId,
  termName,
  classes,
  onDone,
  pending,
  setPending,
}: PublishReadyDialogProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const [notify, setNotify] = React.useState(true);
  const [ticked, setTicked] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [key] = React.useState(newIdempotencyKey);
  const ids = { notify: React.useId(), tick: React.useId() };
  const students = classes.reduce((sum, c) => sum + c.students, 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !ticked) return;
    setPending(true);
    setError(null);
    try {
      const result = await apiClient.post<PublishReadyResponse>(
        `/terms/${termId}/publish-ready`,
        { notifyParents: notify },
        { headers: { 'Idempotency-Key': key } },
      );
      onDone(result);
      onOpenChange(false);
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Publish {termName} results for {plural(classes.length, 'ready class', 'ready classes')}?
        </DialogTitle>
        <DialogDescription>
          {plural(students, 'student')} in total. Each class is published on its own; if one cannot
          be published, the others still are.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        <ul className="grid max-h-48 gap-1 overflow-y-auto rounded-md border border-line bg-subtle p-3 text-small">
          {classes.map((c) => (
            <li key={c.classId} className="flex justify-between gap-3">
              <span className="font-semibold text-ink-900">{c.className}</span>
              <span className="text-ink-600 tabular-nums">{plural(c.students, 'student')}</span>
            </li>
          ))}
        </ul>
        <NotifyParents id={ids.notify} checked={notify} onChange={setNotify}>
          <p>
            One text to each student’s parent ({plural(students, 'text')}, at least{' '}
            {plural(students, 'SMS unit')}). Classes published before only text the parents of
            students whose results changed.
          </p>
        </NotifyParents>
        <div className="flex items-start gap-3">
          <Checkbox
            id={ids.tick}
            className="mt-0.5"
            checked={ticked}
            onCheckedChange={(state) => setTicked(state === true)}
          />
          <Label htmlFor={ids.tick} className="font-normal">
            I have checked these classes and want to publish them now.
          </Label>
        </div>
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
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={!ticked} loading={pending}>
            Publish {plural(classes.length, 'class', 'classes')}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
