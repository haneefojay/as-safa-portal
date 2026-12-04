import type { Metadata } from 'next';
import Link from 'next/link';

// Development-only design pages. `*.dev.tsx` is not a page extension in production builds.
export const metadata: Metadata = { title: 'Design', robots: { index: false } };

const pages = [
  { href: '/dev/tokens', label: 'Tokens' },
  { href: '/dev/components', label: 'Components' },
  { href: '/dev/shells', label: 'Shells' },
  { href: '/dev/fonts', label: 'Fonts' },
];

export default function DevLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div>
      {/* Not part of the product: these pages and this bar are left out of production builds. */}
      <nav aria-label="Design pages" data-dev-chrome className="border-b border-line">
        <ul className="mx-auto flex max-w-[var(--content-max)] flex-wrap items-center gap-1 px-4">
          <li className="mr-2 rounded-sm bg-warning-50 px-2 py-1 text-micro text-warning-600">
            Design preview, development only
          </li>
          {pages.map((page) => (
            <li key={page.href}>
              <Link
                href={page.href}
                className="inline-flex min-h-11 items-center px-3 text-small font-semibold text-ink-600 hover:text-brand-600"
              >
                {page.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
