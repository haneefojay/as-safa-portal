'use client';

import { ErrorState } from '@/components/error-state';

export default function PortalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="This page could not be loaded."
      description="Check your connection, then try again. If it keeps happening, tell the school office."
      onRetry={reset}
    />
  );
}
