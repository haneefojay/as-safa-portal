import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/api-server';
import { loginUrl, roleHome } from '@/lib/auth-redirect';
import { ChangePasswordForm } from './change-password-form';

export const metadata: Metadata = { title: 'Change your password' };

/**
 * First login and after every reset (forced: the API allows nothing else until it is done), and
 * from the profile page later. Outside the portal layout, so it checks the session itself.
 */
export default async function ChangePasswordPage() {
  const me = await getCurrentUser();
  if (!me) redirect(loginUrl('/change-password'));
  const { user } = me;
  const forced = user.mustChangePassword;

  return (
    <>
      <div className="mb-8 text-center">
        <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {forced ? 'Choose your password' : 'Change your password'}
        </h1>
        <p className="mt-2 text-body text-ink-600">
          {forced
            ? `Welcome, ${user.displayName}. Replace the password the school gave you with one only you know.`
            : 'Choose a new password for your account.'}
        </p>
      </div>

      <ChangePasswordForm loginId={user.loginId} role={user.role} firstLogin={forced} />

      <div className="mt-6 grid justify-items-center gap-2 text-small text-ink-600">
        {forced ? (
          <form action="/logout" method="post">
            <p>
              Not {user.displayName}?{' '}
              <button
                type="submit"
                className="font-semibold text-brand-600 underline-offset-4 hover:underline"
              >
                Log out
              </button>
            </p>
          </form>
        ) : (
          <Link
            href={roleHome(user.role)}
            className="font-semibold text-brand-600 underline-offset-4 hover:underline"
          >
            Cancel and go back
          </Link>
        )}
      </div>
    </>
  );
}
