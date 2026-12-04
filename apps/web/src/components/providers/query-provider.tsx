'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { isApiError } from '@/lib/api-client';
import { authRedirectFor } from '@/lib/auth-redirect';

/** Retry a failed GET once, but never on 4xx answers: they will not change on retry. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const [client] = React.useState(() => {
    // One handler for every query and mutation: session ended → login; password change → form.
    const onError = (error: unknown) => {
      const path = `${window.location.pathname}${window.location.search}`;
      const target = authRedirectFor(error, path);
      if (target) router.replace(target);
    };
    return new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: { retry: shouldRetry, staleTime: 30_000, refetchOnWindowFocus: false },
        mutations: { retry: 0 },
      },
    });
  });

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
