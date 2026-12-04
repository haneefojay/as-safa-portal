import type { Metadata } from 'next';
import { Fraunces } from 'next/font/google';
import Link from 'next/link';

// Development-only design pages. `*.dev.tsx` is not a page extension in production builds.
export const metadata: Metadata = { title: 'Design', robots: { index: false } };

const display = Fraunces({
  subsets: ['latin'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-fraunces',
});

const pages = [
  { href: '/dev/tokens', label: 'Tokens' },
  { href: '/dev/components', label: 'Components' },
  { href: '/dev/shells', label: 'Shells' },
];

export default function DevLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={display.variable}>
      <nav aria-label="Design pages" className="border-b border-line">
        <ul className="mx-auto flex max-w-[var(--content-max)] gap-1 px-4">
          {pages.map((page) => (
            <li key={page.href}>
              <Link
                href={page.href}
                className="inline-flex min-h-11 items-center px-3 text-small font-semibold text-ink-600 hover:text-brand-700"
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
