import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Change your password' };

export default function ChangePasswordPage() {
  return (
    <div className="text-center">
      <h1 className="text-h1">Change your password</h1>
      <p className="mt-2 text-body text-ink-600">The change-password form is built in FE-1.1.</p>
    </div>
  );
}
