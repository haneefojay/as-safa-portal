'use client';

import { type CreateTeacherRequest, type Teacher, createTeacherRequestSchema } from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PhoneInput } from '@/components/phone-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { applyApiErrors } from '@/lib/form-errors';

type TeacherFormValues = z.input<typeof createTeacherRequestSchema>;
const FIELDS = ['teacherNumber', 'firstName', 'lastName', 'phone'] as const;

export const EMPTY_TEACHER: TeacherFormValues = {
  teacherNumber: '',
  firstName: '',
  lastName: '',
  phone: '',
};

export function teacherToFormValues(teacher: Teacher): TeacherFormValues {
  return {
    teacherNumber: teacher.teacherNumber,
    firstName: teacher.firstName,
    lastName: teacher.lastName,
    phone: teacher.phone,
  };
}

/** Only the fields that changed, for `PATCH /teachers/:id`. */
export function changedTeacherFields(
  before: Teacher,
  after: CreateTeacherRequest,
): Partial<CreateTeacherRequest> {
  const changes: Partial<CreateTeacherRequest> = {};
  for (const field of FIELDS) {
    if (before[field] !== after[field]) changes[field] = after[field];
  }
  return changes;
}

type TeacherFormProps = {
  defaultValues: TeacherFormValues;
  submitLabel: string;
  onSubmit: (values: CreateTeacherRequest) => Promise<void>;
  onCancel?: () => void;
};

/** Brief §5.4: Teacher ID (the Login ID, ADR-0006), first name, surname, phone. */
export function TeacherForm({ defaultValues, submitLabel, onSubmit, onCancel }: TeacherFormProps) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<TeacherFormValues, unknown, CreateTeacherRequest>({
    resolver: zodResolver(createTeacherRequestSchema),
    defaultValues,
    mode: 'onTouched',
  });

  async function submit(values: CreateTeacherRequest) {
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
    <form noValidate className="grid gap-4" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <FormAlert message={formError} />
      <Card>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="Teacher ID"
            helper="The teacher logs in with this, e.g. T014 or ASA/T/014."
            error={errors.teacherNumber?.message}
            className="sm:col-span-2"
          >
            <FormControl>
              <Input
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="sm:max-w-xs"
                {...register('teacherNumber')}
              />
            </FormControl>
          </FormField>
          <FormField label="First name" error={errors.firstName?.message}>
            <FormControl>
              <Input autoComplete="off" autoCapitalize="words" {...register('firstName')} />
            </FormControl>
          </FormField>
          <FormField label="Surname" error={errors.lastName?.message}>
            <FormControl>
              <Input autoComplete="off" autoCapitalize="words" {...register('lastName')} />
            </FormControl>
          </FormField>
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <FormField
                label="Phone number"
                helper="For contact only. Teachers do not log in with it."
                error={errors.phone?.message}
              >
                <FormControl>
                  <PhoneInput
                    ref={field.ref}
                    name={field.name}
                    value={field.value.startsWith('+') ? field.value : ''}
                    onValueChange={(e164, raw) => field.onChange(e164 ?? raw)}
                    onBlur={field.onBlur}
                  />
                </FormControl>
              </FormField>
            )}
          />
        </CardContent>
      </Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="lg" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
