import Link from 'next/link';
import type * as React from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Crest, SCHOOL_NAME } from './crest';

/**
 * Public website frame. A server component with no client JavaScript. Pages render their content
 * without a <main>: the shell provides it (the skip link's target).
 *
 * The website is paused until the school supplies its content, so the frame has no page links
 * yet, only the portal login. FE-8 adds the website navigation, the phone menu and the full footer.
 */
export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-paper focus:px-4 focus:py-2 focus:shadow-2"
      >
        Skip to content
      </a>
      <header className="border-t-2 border-brand-600 border-b border-b-line bg-paper">
        <div className="mx-auto flex h-16 max-w-[var(--content-max)] items-center gap-4 px-4 lg:h-20 lg:px-8">
          <Link href="/" className="flex min-h-11 items-center gap-3 rounded-md text-ink-900">
            <Crest className="h-10 lg:h-12" />
            <span className="grid leading-tight">
              <span className="font-display text-[1.125rem] font-semibold whitespace-nowrap text-brand-900 lg:text-[1.375rem]">
                {SCHOOL_NAME}
              </span>
              <span className="hidden text-micro font-normal text-ink-600 sm:block">
                Nursery to SS3, Agbara-Igbesa
              </span>
            </span>
          </Link>
          <Link
            href="/login"
            className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ml-auto')}
          >
            Portal login
          </Link>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-[var(--content-max)] px-4 py-6 text-small text-ink-600 lg:px-8">
          © {SCHOOL_NAME}, Agbara-Igbesa, Ogun State
        </p>
      </footer>
    </div>
  );
}
