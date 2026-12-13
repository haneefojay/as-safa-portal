'use client';

import { CalendarRange, Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { useSchool } from '@/components/providers/school-provider';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import {
  type NavGroup,
  ROLE_LABEL,
  isActive,
  navigationFor,
  roleHome,
  usesTabBar,
} from '@/config/navigation';
import { cn } from '@/lib/utils';
import { SCHOOL_NAME } from './crest';
import { type SchoolBrand, SchoolLogo } from './school-logo';
import { UserMenu } from './user-menu';

function Brand({ href, school }: { href: string; school: SchoolBrand }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md text-ink-900"
    >
      <SchoolLogo logoUrl={school?.logoUrl} className="h-9 max-w-20" />
      <span className="grid min-w-0 leading-tight">
        <span className="text-small font-bold">{school?.name ?? SCHOOL_NAME}</span>
        <span className="text-micro font-normal text-ink-600">School portal</span>
      </span>
    </Link>
  );
}

/** The active term, under the crest in the sidebar: every screen works within it. */
function TermLine({ term }: { term: string }) {
  return (
    <p className="flex items-center gap-2 rounded-md bg-subtle px-3 py-2 text-small text-ink-600">
      <CalendarRange className="size-4 shrink-0 text-brand-500" aria-hidden="true" />
      <span className="sr-only">Current term: </span>
      <span className="truncate font-semibold text-ink-900">{term}</span>
    </p>
  );
}

function NavList({
  groups,
  pathname,
  onNavigate,
  dense = false,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
  /** Desktop sidebar (mouse): 36 px rows so the whole Admin list fits; touch sheet keeps 44 px. */
  dense?: boolean;
}) {
  return (
    <nav aria-label="Portal" className={cn('grid', dense ? 'gap-4' : 'gap-5')}>
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="grid gap-0.5">
          {group.label ? <p className="px-3 pb-1 text-micro text-ink-600">{group.label}</p> : null}
          <ul className="grid gap-0.5">
            {group.items.map((item) => {
              const active = isActive(item, pathname);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-3 rounded-md px-3 transition-colors duration-150',
                      'focus-visible:outline-offset-[-2px]',
                      dense
                        ? 'min-h-11 text-[0.875rem] pointer-fine:min-h-9'
                        : 'min-h-11 text-body',
                      active
                        ? 'bg-brand-50 font-semibold text-brand-700 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand-600'
                        : 'text-ink-600 hover:bg-subtle hover:text-ink-900',
                    )}
                  >
                    <Icon
                      className={cn(
                        'size-[18px] shrink-0',
                        active ? 'text-brand-600' : 'text-ink-400',
                      )}
                      aria-hidden="true"
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function TabBar({ groups, pathname }: { groups: NavGroup[]; pathname: string }) {
  const items = groups.flatMap((group) => group.items).slice(0, 4);
  return (
    <nav
      aria-label="Portal"
      data-print-hide
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul
        className="mx-auto grid max-w-md"
        style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}
      >
        {items.map((item) => {
          const active = isActive(item, pathname);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-micro',
                  active
                    ? 'text-brand-700 before:absolute before:inset-x-6 before:top-0 before:h-[3px] before:rounded-b-full before:bg-brand-600'
                    : 'font-normal text-ink-600',
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Logged-in layout on the grey canvas. Desktop (≥ 1024 px): white sidebar with grouped navigation.
 * Smaller screens: a slim top bar (crest, role, account); Admins open navigation from the menu
 * button on the right, teachers and students get a bottom tab bar.
 */
export function PortalShell({
  children,
  term = null,
}: {
  children: React.ReactNode;
  /** The active term ("First Term, 2026/2027" or "No active term"); null if it could not load. */
  term?: string | null;
}) {
  const { user } = useAuth();
  // Name and uploaded logo from Settings (SchoolProvider); null shows the built-in crest.
  const school = useSchool();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const groups = navigationFor(user.role);
  const tabBar = usesTabBar(user.role);
  const home = roleHome(user.role);
  const schoolName = school?.name ?? SCHOOL_NAME;

  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-paper focus:px-4 focus:py-2 focus:shadow-2"
      >
        Skip to content
      </a>

      {/* Sidebar (desktop) */}
      <aside
        data-print-hide
        className="fixed inset-y-0 left-0 hidden w-[var(--sidebar-width)] flex-col border-r border-line bg-paper lg:flex"
      >
        <div className="grid gap-3 px-4 pt-4 pb-5">
          <Brand href={home} school={school} />
          {term ? <TermLine term={term} /> : null}
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavList groups={groups} pathname={pathname} dense />
        </div>
        <div className="border-t border-line p-2">
          <UserMenu />
        </div>
      </aside>

      {/* Top bar (phones and tablets) */}
      <header
        data-print-hide
        className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-paper pr-1 pl-3 lg:hidden"
      >
        {/* No min-w-0: the link never shrinks past its logo (the name truncates, then the term). */}
        <Link href={home} className="flex min-h-11 items-center gap-2.5 rounded-md text-ink-900">
          <SchoolLogo logoUrl={school?.logoUrl} className="h-8 max-w-20" />
          <span className="sr-only sm:not-sr-only sm:truncate sm:text-small sm:font-bold">
            {schoolName}
          </span>
        </Link>
        <Badge tone="brand" className="ml-1.5 shrink-0">
          {ROLE_LABEL[user.role]}
        </Badge>
        {term ? (
          <p className="ml-2 min-w-0 truncate text-small text-ink-600" title={term}>
            <span className="sr-only">Current term: </span>
            {term}
          </p>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center">
          <UserMenu compact />
          {tabBar ? null : (
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger className="inline-flex size-11 items-center justify-center rounded-md text-ink-900 hover:bg-subtle">
                <Menu className="size-5" aria-hidden="true" />
                <span className="sr-only">Open menu</span>
              </SheetTrigger>
              <SheetContent side="right" className="px-3 pt-4 pb-6">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <div className="mb-5 px-1">
                  <Brand href={home} school={school} />
                </div>
                <NavList
                  groups={groups}
                  pathname={pathname}
                  onNavigate={() => setMenuOpen(false)}
                />
              </SheetContent>
            </Sheet>
          )}
        </div>
      </header>

      <div className="lg:pl-[var(--sidebar-width)]">
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            'mx-auto w-full max-w-[var(--content-max)] px-4 py-6 outline-none sm:px-6 lg:px-10 lg:py-9 print:p-0',
            tabBar && 'pb-24 lg:pb-10 print:pb-0',
          )}
        >
          {children}
        </main>
      </div>

      {tabBar ? <TabBar groups={groups} pathname={pathname} /> : null}
    </div>
  );
}
