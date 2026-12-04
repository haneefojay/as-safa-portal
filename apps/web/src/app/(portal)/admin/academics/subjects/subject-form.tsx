'use client';

import { type CreateSubjectRequest, type Subject, createSubjectRequestSchema } from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { applyApiErrors } from '@/lib/form-errors';

type Values = z.input<typeof createSubjectRequestSchema>;
const FIELDS = ['name', 'code'] as const;

/**
 * Name and optional short code of a catalogue subject. Used in the Subjects page dialog and in a
 * class's "Add a new subject" box (FE-2.3), so both follow the same rules.
 */
export function SubjectForm({
  subject,
  defaultName = '',
  submitLabel,
  onSubmit,
  onCancel,
}: {
  subject: Subject | null;
  defaultName?: string;
  submitLabel: string;
  onSubmit: (values: CreateSubjectRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, CreateSubjectRequest>({
    resolver: zodResolver(createSubjectRequestSchema),
    defaultValues: { name: subject?.name ?? defaultName, code: subject?.code ?? '' },
    mode: 'onTouched',
  });

  async function submit(values: CreateSubjectRequest) {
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

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <FormAlert message={formError} />
      <FormField
        label="Name"
        helper="As printed on report cards, e.g. Basic Science."
        error={errors.name?.message}
      >
        <FormControl>
          <Input autoComplete="off" autoCapitalize="words" {...register('name')} />
        </FormControl>
      </FormField>
      <FormField
        label="Short code"
        optional
        helper="Up to 10 letters or digits, e.g. BSC."
        error={errors.code?.message}
      >
        <FormControl>
          <Input
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="uppercase"
            {...register('code')}
          />
        </FormControl>
      </FormField>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
