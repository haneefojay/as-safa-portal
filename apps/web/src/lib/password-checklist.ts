import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PasswordProblem,
  newPasswordProblems,
} from '@asafa/shared';

export type ChecklistItem = { id: string; label: string; met: boolean };

/**
 * The rules for a new password (ADR-0005, `@asafa/shared` password.ts) as a checklist that
 * updates while the user types. Nothing is "met" until something is typed, so an empty field
 * never shows ticks.
 */
export function passwordChecklist(
  newPassword: string,
  context: { loginId: string; currentPassword?: string },
): ChecklistItem[] {
  const typed = newPassword.length > 0;
  const problems = new Set(
    newPasswordProblems(newPassword, {
      loginId: context.loginId,
      // An empty current password says nothing yet about "different from current".
      ...(context.currentPassword ? { currentPassword: context.currentPassword } : {}),
    }),
  );
  return [
    {
      id: 'length',
      label: `${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters`,
      met:
        typed &&
        !problems.has(PasswordProblem.TOO_SHORT) &&
        !problems.has(PasswordProblem.TOO_LONG),
    },
    {
      id: 'common',
      label: 'Not a common password',
      met: typed && !problems.has(PasswordProblem.TOO_COMMON),
    },
    {
      id: 'login-id',
      label: 'Not your Login ID',
      met: typed && !problems.has(PasswordProblem.SAME_AS_LOGIN_ID),
    },
    {
      id: 'current',
      label: 'Different from your current password',
      met: typed && !problems.has(PasswordProblem.SAME_AS_CURRENT),
    },
  ];
}
