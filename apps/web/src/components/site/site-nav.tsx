'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import type { NavLink } from '@/content/site';
import { cn } from '@/lib/utils';
import { enquireButtonClasses } from './styles';

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Website navigation (FE-8.1): links in the header from 1024 px, a sheet on phones and tablets.
 * The only client component in the site frame (it needs the current path and the sheet state).
 */
export function SiteNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <nav aria-label="Main" className="hidden lg:block">
        <ul className="flex items-center gap-1">
          {links.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex min-h-11 items-center rounded-md px-3 text-body font-semibold text-ink-900 hover:text-brand-600',
                    // Gold underline marks the current section.
                    active &&
                      'text-brand-900 after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:rounded-full after:bg-accent-500',
                  )}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className="inline-flex size-11 items-center justify-center rounded-md text-ink-900 hover:bg-brand-50 lg:hidden">
          <Menu className="size-5" aria-hidden="true" />
          <span className="sr-only">Open menu</span>
        </SheetTrigger>
        <SheetContent side="right" className="flex flex-col gap-6 px-4 pt-6 pb-8">
          <SheetTitle className="px-2 text-h3 text-brand-900">Menu</SheetTitle>
          <nav aria-label="Main">
            <ul className="grid gap-1">
              {[{ href: '/', label: 'Home' }, ...links].map((link) => {
                const active = link.href === '/' ? pathname === '/' : isActive(pathname, link.href);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'flex min-h-12 items-center rounded-md px-3 text-control font-semibold text-ink-900 hover:bg-brand-50',
                        active && 'bg-brand-50 text-brand-800',
                      )}
                    >
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="mt-auto grid gap-3">
            <Link
              href="/admissions#enquire"
              onClick={() => setOpen(false)}
              className={enquireButtonClasses('lg', 'w-full')}
            >
              Enquire about admission
            </Link>
            <Link
              href="/login"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-center rounded-md text-body font-semibold text-brand-600 underline-offset-4 hover:underline"
            >
              Portal login
            </Link>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
