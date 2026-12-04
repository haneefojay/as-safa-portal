'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import * as React from 'react';

/**
 * List state (search, filters, page) kept in the URL, so the back button, a refresh and a shared
 * link all show the same list. Changing any filter goes back to page 1.
 */
export function useListParams<TKey extends string>(keys: readonly TKey[]) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const values = {} as Record<TKey, string>;
  for (const key of keys) values[key] = searchParams.get(key) ?? '';
  const pageNumber = Number(searchParams.get('page'));
  const page = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;

  // The query last asked for, until the URL shows it: Next commits `router.replace` after a
  // render, so two quick changes (clear a chip, then pick a date) would otherwise both start from
  // the old query and the second would undo the first.
  const pending = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (searchParams.toString() === pending.current) pending.current = null;
  }, [searchParams]);

  const update = React.useCallback(
    (changes: Partial<Record<TKey | 'page', string | number | null>>) => {
      const next = new URLSearchParams(pending.current ?? searchParams.toString());
      for (const [key, value] of Object.entries(changes) as [string, string | number | null][]) {
        if (value === null || value === '' || value === undefined) next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in changes)) next.delete('page');
      if (next.get('page') === '1') next.delete('page');
      const query = next.toString();
      pending.current = query;
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  return { values, page, update };
}
