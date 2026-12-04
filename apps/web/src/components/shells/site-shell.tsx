import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { buttonVariants } from '@/components/ui/button';
import { SITE_NAV } from '@/config/navigation';
import { cn } from '@/lib/utils';
import { Crest, SCHOOL_NAME } from './crest';
import { SiteMenu } from './site-menu';

/**
 * Public website frame. A server component; the phone menu is a <details> element, so it works
 * on slow connections and with JavaScript off. Pages render their content without a <main>:
 * the shell provides it (the skip link's target).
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
      <header className="relative z-30 border-t-2 border-brand-500 border-b border-b-line bg-paper">
        <div className="mx-auto flex h-16 max-w-[var(--content-max)] items-center gap-6 px-4 lg:h-20 lg:px-8">
          <Link href="/" className="flex min-h-11 items-center gap-3 rounded-md text-ink-900">
            <Crest className="h-10 lg:h-12" />
            <span className="grid leading-tight">
              <span className="font-display text-[1.125rem] font-semibold text-brand-900 lg:text-[1.375rem]">
                {SCHOOL_NAME}
              </span>
              <span className="text-micro font-normal text-ink-600">
                Nursery to SS3, Agbara-Igbesa
              </span>
            </span>
          </Link>

          <nav aria-label="Main" className="ml-auto hidden items-center gap-1 lg:flex">
            {SITE_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center rounded-md px-3 text-body font-medium text-ink-600 hover:text-brand-700"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/login"
              className="ml-2 inline-flex min-h-11 items-center rounded-md px-3 text-body font-semibold text-brand-700 hover:underline"
            >
              Portal login
            </Link>
            <Link href="/admissions#enquire" className={cn(buttonVariants(), 'ml-2')}>
              Enquire
            </Link>
          </nav>

          <SiteMenu className="group ml-auto lg:hidden">
            <summary className="inline-flex size-11 cursor-pointer list-none items-center justify-center rounded-md text-ink-900 hover:bg-subtle [&::-webkit-details-marker]:hidden">
              <Menu className="size-6 group-open:hidden" aria-hidden="true" />
              <X className="hidden size-6 group-open:block" aria-hidden="true" />
              <span className="sr-only">Menu</span>
            </summary>
            <nav
              aria-label="Main"
              className="absolute inset-x-0 top-full border-b border-line bg-paper px-4 pt-2 pb-5 shadow-2"
            >
              <ul className="grid">
                {SITE_NAV.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="flex min-h-12 items-center border-b border-line text-body font-medium text-ink-900"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-4 grid gap-2">
                <Link href="/admissions#enquire" className={buttonVariants({ block: true })}>
                  Enquire
                </Link>
                <Link
                  href="/login"
                  className={buttonVariants({ variant: 'secondary', block: true })}
                >
                  Portal login
                </Link>
              </div>
            </nav>
          </SiteMenu>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="bg-brand-900 text-white">
        <div className="mx-auto grid max-w-[var(--content-max)] gap-8 px-4 py-10 sm:grid-cols-[2fr_1fr_1fr] lg:px-8">
          <div className="grid content-start gap-3">
            <div className="flex items-center gap-3">
              <Crest className="h-10" />
              <span className="font-display text-[1.25rem] font-semibold">{SCHOOL_NAME}</span>
            </div>
            {/* TODO(content): full address, phone and office hours from the school (Q16). */}
            <p className="max-w-sm text-small text-brand-100">
              Agbara-Igbesa, Ogun State, Nigeria. Nursery, Primary and Secondary (JSS1 to SS3).
            </p>
          </div>
          <nav aria-label="Footer" className="grid content-start gap-2 text-small">
            {SITE_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-brand-100 hover:text-white hover:underline focus-visible:outline-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="grid content-start gap-2 text-small">
            <Link
              href="/login"
              className="text-brand-100 hover:text-white hover:underline focus-visible:outline-white"
            >
              Portal login
            </Link>
            <Link
              href="/privacy"
              className="text-brand-100 hover:text-white hover:underline focus-visible:outline-white"
            >
              Privacy
            </Link>
          </div>
        </div>
        <div className="border-t border-white/15">
          <p className="mx-auto max-w-[var(--content-max)] px-4 py-4 text-micro font-normal text-brand-100 lg:px-8">
            © {SCHOOL_NAME}
          </p>
        </div>
      </footer>
    </div>
  );
}
