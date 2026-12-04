import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Change your password' };

export default function ChangePasswordPage() {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-h1 text-ink-900">Change your password</h1>
      <p className="mt-2 text-body text-ink-600">The change-password form is built in FE-1.1.</p>
    </main>
  );
}
