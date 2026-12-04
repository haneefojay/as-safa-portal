'use client';

import * as React from 'react';

/**
 * Whether a CSS media query matches. The server and first render assume `serverDefault`, so a
 * layout that renders different markup per size only switches after hydration.
 */
export function useMediaQuery(query: string, serverDefault = true): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverDefault,
  );
}
