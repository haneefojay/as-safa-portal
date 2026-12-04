import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Log in' };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-h2">Log in</h1>
      <p className="mt-1 text-body text-ink-600">The login form is built in FE-1.1.</p>
    </>
  );
}
