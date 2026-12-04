import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin home' };

export default function AdminHomePage() {
  return (
    <section>
      <h1 className="text-h1 text-ink-900">Admin home</h1>
      <p className="mt-2 text-body text-ink-600">This home page is built in FE-1.2.</p>
    </section>
  );
}
