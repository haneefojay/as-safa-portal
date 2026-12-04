'use client';

import { type LoginRequest, type LoginResponse, loginRequestSchema } from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient, isApiError } from '@/lib/api-client';
import { destinationAfterLogin } from '@/lib/auth-redirect';
import { friendlyMessage, messageForCode } from '@/lib/error-messages';

/** Messages for a failed login (FE-1.1): always generic, never "no such user". */
export function loginErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 401) return messageForCode('INVALID_CREDENTIALS');
    // Locked (423) and the per-IP limit (429) read the same to the person at the phone.
    if (error.status === 423 || error.status === 429) {
      return messageForCode('ACCOUNT_TEMPORARILY_LOCKED');
    }
  }
  return friendlyMessage(error);
}

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    resetField,
    setFocus,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { loginId: '', password: '' },
  });

  async function onSubmit(values: LoginRequest) {
    setFormError(null);
    try {
      const { user } = await apiClient.post<LoginResponse>('/auth/login', values);
      router.replace(destinationAfterLogin(user, next));
      router.refresh();
    } catch (error) {
      setFormError(loginErrorMessage(error));
      resetField('password');
      setFocus('password');
      throw error; // keeps isSubmitSuccessful false
    }
  }

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => void handleSubmit(onSubmit)(event).catch(() => undefined)}
    >
      <FormAlert message={formError} />

      <FormField
        label="Login ID"
        helper="Students: Admission Number. Teachers: Teacher ID. Admins: username."
        error={errors.loginId?.message}
      >
        <FormControl>
          <Input
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            {...register('loginId')}
          />
        </FormControl>
      </FormField>

      <FormField label="Password" error={errors.password?.message}>
        <FormControl>
          <PasswordInput
            autoComplete="current-password"
            enterKeyHint="go"
            {...register('password')}
          />
        </FormControl>
      </FormField>

      {/* Stays busy after success until the next page has loaded. */}
      <Button type="submit" size="lg" block loading={isSubmitting || isSubmitSuccessful}>
        Log in
      </Button>
    </form>
  );
}
