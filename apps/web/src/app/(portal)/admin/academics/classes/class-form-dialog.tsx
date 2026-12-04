'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type ClassLevel,
  type CreateClassRequest,
  type SchoolClass,
  createClassRequestSchema,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { applyApiErrors } from '@/lib/form-errors';

type Values = z.input<typeof createClassRequestSchema>;
const FIELDS = ['name', 'level', 'sortOrder'] as const;

type ClassFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null: add a class; a class: edit it. */
  schoolClass: SchoolClass | null;
  /** Where a new class of each level goes in the order (last in its level). */
  suggestedOrder: (level: ClassLevel) => number;
  onSubmit: (values: CreateClassRequest) => Promise<void>;
};

/** Add or edit a class: name, level and its place in the order. */
export function ClassFormDialog({
  open,
  onOpenChange,
  schoolClass,
  suggestedOrder,
  onSubmit,
}: ClassFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{schoolClass ? `Edit ${schoolClass.name}` : 'Add a class'}</DialogTitle>
          <DialogDescription>Arms are separate classes, e.g. JSS1 A and JSS1 B.</DialogDescription>
        </DialogHeader>
        {open ? (
          <ClassForm
            key={schoolClass?.id ?? 'new'}
            schoolClass={schoolClass}
            suggestedOrder={suggestedOrder}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ClassForm({
  schoolClass,
  suggestedOrder,
  onSubmit,
  onCancel,
}: Omit<ClassFormDialogProps, 'open' | 'onOpenChange'> & { onCancel: () => void }) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    getFieldState,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, CreateClassRequest>({
    resolver: zodResolver(createClassRequestSchema),
    defaultValues: {
      name: schoolClass?.name ?? '',
      level: schoolClass?.level,
      sortOrder: schoolClass?.sortOrder,
    },
    mode: 'onTouched',
  });

  async function submit(values: CreateClassRequest) {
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
        helper="As it appears on report cards, e.g. JSS2 A."
        error={errors.name?.message}
      >
        <FormControl>
          <Input autoComplete="off" {...register('name')} />
        </FormControl>
      </FormField>
      <Controller
        control={control}
        name="level"
        render={({ field }) => (
          <FormField
            label="Level"
            helper="Senior Secondary classes choose subjects per student."
            error={errors.level?.message}
          >
            <Select
              value={field.value ?? ''}
              onValueChange={(level: ClassLevel) => {
                field.onChange(level);
                // A new class goes last in its level unless the Admin typed an order.
                if (!schoolClass && !getFieldState('sortOrder').isDirty) {
                  setValue('sortOrder', suggestedOrder(level));
                }
              }}
            >
              <FormControl>
                <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                  <SelectValue placeholder="Choose a level" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {CLASS_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>
                    {CLASS_LEVEL_LABELS[level]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}
      />
      <FormField
        label="Order"
        helper="Lower numbers come first in lists and promotion."
        error={errors.sortOrder?.message}
      >
        <FormControl>
          <Input
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
            {...register('sortOrder', {
              setValueAs: (value: unknown) =>
                value === '' || value === undefined ? undefined : Number(value),
            })}
          />
        </FormControl>
      </FormField>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {schoolClass ? 'Save class' : 'Add class'}
        </Button>
      </DialogFooter>
    </form>
  );
}
