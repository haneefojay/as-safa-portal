'use client';

import {
  type ChangePasswordRequest,
  ErrorCode,
  PASSWORD_PROBLEM_MESSAGES,
  type Role,
  changePasswordRequestSchema,
  newPasswordProblems,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PasswordChecklist } from '@/components/password-checklist';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { apiClient, isApiError } from '@/lib/api-client';
import { authRedirectFor, roleHome } from '@/lib/auth-redirect';
import { applyApiErrors } from '@/lib/form-errors';
import { passwordChecklist } from '@/lib/password-checklist';

const FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'] as const;

type ChangePasswordFormProps = {
  /** Normalised Login ID, for the "not your Login ID" rule. */
  loginId: string;
  role: Role;
  /** First login (or after a reset): the current password is the one the school gave out. */
  firstLogin: boolean;
};

export function ChangePasswordForm({ loginId, role, firstLogin }: ChangePasswordFormProps) {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);
  const checklistId = React.useId();

  // Shared schema for length, common list and match; the rules that need context (Login ID,
  // current password) are added here with the same shared function the API uses.
  const resolver = React.useMemo(
    () =>
      zodResolver(
        changePasswordRequestSchema.superRefine((value, ctx) => {
          for (const problem of newPasswordProblems(value.newPassword, {
            loginId,
            currentPassword: value.currentPassword,
          })) {
            if (problem === 'SAME_AS_LOGIN_ID' || problem === 'SAME_AS_CURRENT') {
              ctx.addIssue({
                code: 'custom',
                path: ['newPassword'],
                message: PASSWORD_PROBLEM_MESSAGES[problem],
              });
            }
          }
        }),
      ),
    [loginId],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<ChangePasswordRequest>({
    resolver,
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const [newPassword, currentPassword] = useWatch({
    control,
    name: ['newPassword', 'currentPassword'],
  });
  const checklist = passwordChecklist(newPassword, { loginId, currentPassword });

  async function onSubmit(values: ChangePasswordRequest) {
    setFormError(null);
    try {
      await apiClient.post('/auth/change-password', values);
      toast.success('Password changed.');
      router.replace(roleHome(role));
      router.refresh();
    } catch (error) {
      const redirect = authRedirectFor(error, '/change-password');
      if (redirect) {
        router.replace(redirect);
        throw error;
      }
      if (isApiError(error) && error.code === ErrorCode.INVALID_CURRENT_PASSWORD) {
        setError('currentPassword', { message: 'This is not your current password.' });
        setFocus('currentPassword');
        throw error;
      }
      const message = applyApiErrors(error, FIELDS, (field, text) =>
        setError(field, { message: text }),
      );
      setFormError(message);
      throw error;
    }
  }

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => void handleSubmit(onSubmit)(event).catch(() => undefined)}
    >
      <FormAlert message={formError} />

      {/* Lets password managers save the new password against the right account. */}
      <input type="text" name="username" autoComplete="username" value={loginId} readOnly hidden />

      <FormField
        label="Current password"
        helper={firstLogin ? 'The password the school gave you.' : undefined}
        error={errors.currentPassword?.message}
      >
        <FormControl>
          <PasswordInput
            autoComplete="current-password"
            enterKeyHint="next"
            {...register('currentPassword')}
          />
        </FormControl>
      </FormField>

      <FormField label="New password" error={errors.newPassword?.message}>
        <div className="grid gap-2">
          <FormControl aria-describedby={checklistId}>
            <PasswordInput
              autoComplete="new-password"
              enterKeyHint="next"
              {...register('newPassword')}
            />
          </FormControl>
          <PasswordChecklist id={checklistId} items={checklist} />
        </div>
      </FormField>

      <FormField label="Type the new password again" error={errors.confirmPassword?.message}>
        <FormControl>
          <PasswordInput
            autoComplete="new-password"
            enterKeyHint="done"
            {...register('confirmPassword')}
          />
        </FormControl>
      </FormField>

      <Button type="submit" size="lg" block loading={isSubmitting || isSubmitSuccessful}>
        Change password
      </Button>
    </form>
  );
}
