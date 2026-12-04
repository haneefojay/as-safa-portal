'use client';

import { usePathname } from 'next/navigation';
import * as React from 'react';

/**
 * The website's phone menu. A plain <details>, so it opens without JavaScript; once JavaScript
 * has loaded it also closes on navigation, on a link tap and on Escape (focus returns to the
 * button).
 */
export function SiteMenu({ className, children }: React.ComponentProps<'details'>) {
  const ref = React.useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  React.useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  return (
    <details
      ref={ref}
      className={className}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a') && ref.current) ref.current.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !ref.current?.open) return;
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }}
    >
      {children}
    </details>
  );
}
