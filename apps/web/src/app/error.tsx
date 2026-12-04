'use client';

import { ErrorState } from '@/components/error-state';

/** Catches errors above the portal's own boundary, e.g. the API being unreachable. */
export default function RootError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-16">
      <ErrorState
        title="The portal is not responding."
        description="Check your connection, then try again in a few minutes. If it keeps happening, tell the school office."
        onRetry={reset}
      />
    </main>
  );
}
