import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import { BRAND_THEME_COLOUR } from '@/config/brand';
import '@/styles/globals.css';

// One family for the whole app (design system v0.4). Compare options at /dev/fonts.
const ui = Geist({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-brand',
});

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'As-Safa Academy';

export const metadata: Metadata = {
  title: { default: appName, template: `%s | ${appName}` },
  description: 'As-Safa Academy, Agbara-Igbesa, Ogun State. Nursery to SS3.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Android Chrome: shrink the page when the keyboard opens, so dialogs stay above it.
  interactiveWidget: 'resizes-content',
  themeColor: BRAND_THEME_COLOUR,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG" className={ui.variable}>
      <body>{children}</body>
    </html>
  );
}
