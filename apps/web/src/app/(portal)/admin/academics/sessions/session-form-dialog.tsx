'use client';

import {
  type AcademicSession,
  type CreateSessionRequest,
  createSessionRequestSchema,
  isIsoDate,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { DatePicker } from '@/components/date-picker';
import { FormAlert } from '@/components/form-alert';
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
import { Input } from '@/components/ui/input';
import { applyApiErrors } from '@/lib/form-errors';

type Values = z.input<typeof createSessionRequestSchema>;
const FIELDS = ['name', 'startDate', 'endDate'] as const;

type SessionFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null: add a session; a session: change its name or dates. */
  session: AcademicSession | null;
  /** Prefilled name for a new session (the year after the latest one). */
  suggestedName?: string;
  onSubmit: (values: CreateSessionRequest) => Promise<void>;
};

/** Add a session (it starts with First, Second and Third Term, undated) or edit one. */
export function SessionFormDialog({
  open,
  onOpenChange,
  session,
  suggestedName = '',
  onSubmit,
}: SessionFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{session ? `Edit ${session.name}` : 'Add a session'}</DialogTitle>
          <DialogDescription>
            {session
              ? 'Term dates must stay inside the session.'
              : 'It comes with First, Second and Third Term. You add their dates next.'}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <SessionForm
            key={session?.id ?? 'new'}
            session={session}
            suggestedName={suggestedName}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function SessionForm({
  session,
  suggestedName,
  onSubmit,
  onCancel,
}: {
  session: AcademicSession | null;
  suggestedName: string;
  onSubmit: (values: CreateSessionRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, CreateSessionRequest>({
    resolver: zodResolver(createSessionRequestSchema),
    defaultValues: {
      name: session?.name ?? suggestedName,
      startDate: session?.startDate ?? '',
      endDate: session?.endDate ?? '',
    },
    mode: 'onTouched',
  });

  async function submit(values: CreateSessionRequest) {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      let first: (typeof FIELDS)[number] | null = null;
      setFormError(
        applyApiErrors(error, FIELDS, (field, text) => {
          setError(field, { message: text });
          first ??= field;
        }),
      );
      if (first) setFocus(first);
    }
  }

  const year = new Date().getFullYear();

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <FormAlert message={formError} />
      <FormField
        label="Session"
        helper="Two consecutive years, e.g. 2026/2027."
        error={errors.name?.message}
      >
        <FormControl>
          <Input
            autoComplete="off"
            inputMode="numeric"
            placeholder="2026/2027"
            {...register('name')}
          />
        </FormControl>
      </FormField>
      <div className="grid gap-5 sm:grid-cols-2">
        {(['startDate', 'endDate'] as const).map((name) => (
          <Controller
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <FormField
                label={name === 'startDate' ? 'Starts' : 'Ends'}
                error={errors[name]?.message}
              >
                <FormControl>
                  <DatePicker
                    ref={field.ref}
                    name={field.name}
                    value={isIsoDate(field.value) ? field.value : ''}
                    onValueChange={(iso, raw) => field.onChange(iso ?? raw)}
                    onBlur={field.onBlur}
                    fromYear={year - 2}
                    toYear={year + 3}
                  />
                </FormControl>
              </FormField>
            )}
          />
        ))}
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {session ? 'Save session' : 'Add session'}
        </Button>
      </DialogFooter>
    </form>
  );
}
