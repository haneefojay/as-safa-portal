import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Log in' };

export default function LoginPage() {
  return (
    <div className="text-center">
      <h1 className="text-[2rem] leading-tight font-bold tracking-[-0.02em]">Welcome back</h1>
      <p className="mt-2 text-body text-ink-600">The login form is built in FE-1.1.</p>
    </div>
  );
}
