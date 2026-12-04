import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Results',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** Parent results page (FE-6.1). Server component; must work without JavaScript. */
export default function ParentResultsPage() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-h1 text-ink-900">Results</h1>
      <p className="mt-2 text-body text-ink-600">The parent results page is built in FE-6.1.</p>
    </main>
  );
}
