import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { getCurrentUser, getPublicSchool } from '@/lib/api-server';
import { destinationAfterLogin } from '@/lib/auth-redirect';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next: rawNext } = await searchParams;
  const next = typeof rawNext === 'string' ? rawNext : null;

  // Already logged in on this phone: go straight on.
  const [me, school] = await Promise.all([getCurrentUser(), getPublicSchool()]);
  if (me) redirect(destinationAfterLogin(me.user, next));

  return (
    <>
      <div className="mb-8 text-center">
        <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.02em]">Welcome back</h1>
        <p className="mt-2 text-body text-ink-600">
          Log in to the {school?.name ?? SCHOOL_NAME} portal.
        </p>
      </div>
      <LoginForm next={next} />
      <p className="mt-6 text-center text-small text-ink-600">
        Forgotten your password? Ask the school office to reset it.
      </p>
    </>
  );
}
