'use client';

import { type Admin, type CreateAdminRequest, createAdminRequestSchema } from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { useForm } from 'react-hook-form';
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
import { applyApiErrors } from '@/lib/form-errors';

type Values = z.input<typeof createAdminRequestSchema>;
const FIELDS = ['username', 'displayName'] as const;

type AdminFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null: add a new Admin; an Admin: change their name (the username is their Login ID). */
  admin: Admin | null;
  onSubmit: (values: CreateAdminRequest) => Promise<void>;
};

/** Add an Admin (username, name) or rename one; the dialog stays open on API errors. */
export function AdminFormDialog({ open, onOpenChange, admin, onSubmit }: AdminFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{admin ? `Change ${admin.displayName}’s name` : 'Add an Admin'}</DialogTitle>
          <DialogDescription>
            {admin
              ? 'This is the name shown in the portal and the audit log.'
              : 'You will see their password once. They choose their own when they first log in.'}
          </DialogDescription>
        </DialogHeader>
        {/* Keyed so each opening starts from fresh values. */}
        {open ? (
          <AdminForm
            key={admin?.id ?? 'new'}
            admin={admin}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AdminForm({
  admin,
  onSubmit,
  onCancel,
}: {
  admin: Admin | null;
  onSubmit: (values: CreateAdminRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, CreateAdminRequest>({
    // Renaming keeps the stored username, which passes the same schema; only the name is sent.
    resolver: zodResolver(createAdminRequestSchema),
    defaultValues: { username: admin?.username ?? '', displayName: admin?.displayName ?? '' },
    mode: 'onTouched',
  });

  async function submit(values: CreateAdminRequest) {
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
      {admin ? null : (
        <FormField
          label="Username"
          helper="They log in with this. Letters, digits, dots and underscores, e.g. bisi.adeyemi."
          error={errors.username?.message}
        >
          <FormControl>
            <Input
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              {...register('username')}
            />
          </FormControl>
        </FormField>
      )}
      <FormField
        label="Name"
        helper="As staff know them, e.g. Mrs Bisi Adeyemi."
        error={errors.displayName?.message}
      >
        <FormControl>
          <Input autoComplete="off" autoCapitalize="words" {...register('displayName')} />
        </FormControl>
      </FormField>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {admin ? 'Save name' : 'Add Admin'}
        </Button>
      </DialogFooter>
    </form>
  );
}
