import { Fraunces } from 'next/font/google';

// Fraunces is for website headings only (design system); the portal never downloads it.
const display = Fraunces({
  subsets: ['latin'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-fraunces',
});

export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className={display.variable}>{children}</div>;
}
