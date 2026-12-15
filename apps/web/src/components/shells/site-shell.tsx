import Link from 'next/link';
import type * as React from 'react';
import { PhoneLink, WhatsAppLink } from '@/components/site/contact-links';
import { SiteNav } from '@/components/site/site-nav';
import { containerClasses, enquireButtonClasses } from '@/components/site/styles';
import { CONTACT, FALLBACK_ADDRESS, FALLBACK_MOTTO, SITE_NAV } from '@/content/site';
import { getSiteSchool } from '@/lib/api-public';
import { cn } from '@/lib/utils';
import { SCHOOL_NAME } from './crest';
import { SchoolLogo } from './school-logo';

/**
 * Public website frame (FE-8.1). A server component; the navigation is the only client island.
 * Pages render their content without a <main>: the shell provides it (the skip link's target).
 *
 * `data-theme="site"` switches the palette to the school's navy and gold (site-theme.css); the
 * portal keeps its blue. The school's name, motto, address, phone and logo come from Settings.
 */
export async function SiteShell({ children }: { children: React.ReactNode }) {
  const school = await getSiteSchool();
  const name = school?.name ?? SCHOOL_NAME;
  const address = school?.address || FALLBACK_ADDRESS;
  const motto = school?.motto ?? FALLBACK_MOTTO;
  const phones = school?.phone
    ? [school.phone, ...CONTACT.phones.filter((phone) => phone !== school.phone)]
    : CONTACT.phones;

  return (
    <div data-theme="site" className="flex min-h-dvh flex-col bg-paper">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-paper focus:px-4 focus:py-2 focus:shadow-2"
      >
        Skip to content
      </a>
      <header className="border-t-4 border-brand-900 border-b border-b-line bg-paper">
        <div className={cn(containerClasses, 'flex h-16 items-center gap-3 lg:h-20 lg:gap-6')}>
          <Link
            href="/"
            className="mr-auto flex min-h-11 min-w-0 items-center gap-3 rounded-md text-ink-900"
          >
            <SchoolLogo logoUrl={school?.logoUrl} className="h-10 max-w-16 lg:h-12" />
            <span className="grid min-w-0 leading-tight">
              <span className="truncate text-[1.0625rem] font-bold text-brand-900 lg:text-[1.25rem]">
                {name}
              </span>
              <span className="hidden truncate text-micro font-normal text-ink-600 sm:block">
                Nursery to SS3, Agbara-Igbesa
              </span>
            </span>
          </Link>
          <SiteNav links={SITE_NAV} />
          <div className="hidden items-center gap-2 sm:flex">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-md px-3 text-body font-semibold text-brand-600 underline-offset-4 hover:underline"
            >
              Portal login
            </Link>
            <Link href="/admissions#enquire" className={enquireButtonClasses('sm')}>
              Enquire
            </Link>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="bg-brand-900 text-brand-100">
        <div
          className={cn(
            containerClasses,
            'grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr] lg:py-16',
          )}
        >
          <div className="grid content-start gap-3">
            <p className="text-h2 text-white">{name}</p>
            <p className="text-body text-accent-500">{motto}</p>
            <address className="max-w-sm text-body not-italic">{address}</address>
          </div>
          <div className="grid content-start gap-3">
            <h2 className="text-h3 text-white">Contact</h2>
            <ul className="grid gap-2 text-body">
              {phones.map((phone) => (
                <li key={phone}>
                  Call <PhoneLink phone={phone} className="text-white" />
                </li>
              ))}
              <li>
                WhatsApp <WhatsAppLink phone={CONTACT.whatsapp} className="text-white" />
              </li>
              <li>
                <a href={`mailto:${CONTACT.email}`} className="break-all text-white underline">
                  {CONTACT.email}
                </a>
              </li>
            </ul>
          </div>
          <nav aria-label="Footer" className="grid content-start gap-3">
            <h2 className="text-h3 text-white">The school</h2>
            <ul className="grid gap-2 text-body">
              {SITE_NAV.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-white underline-offset-4 hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/privacy" className="text-white underline-offset-4 hover:underline">
                  Privacy notice
                </Link>
              </li>
              <li>
                <Link href="/login" className="text-white underline-offset-4 hover:underline">
                  Portal login
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-white/15">
          <p className={cn(containerClasses, 'py-5 text-small')}>
            © {new Date().getFullYear()} {name}, Agbara-Igbesa, Ogun State
          </p>
        </div>
      </footer>
    </div>
  );
}
