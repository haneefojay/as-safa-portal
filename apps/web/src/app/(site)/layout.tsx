import type { Metadata, Viewport } from 'next';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { SiteShell } from '@/components/shells/site-shell';
import { SITE_THEME_COLOUR } from '@/config/brand';
import { siteEnv } from '@/env';

export function generateMetadata(): Metadata {
  return {
    // Canonical URLs, Open Graph links and the sitemap use the public origin (Q14: the domain).
    metadataBase: new URL(siteEnv().APP_ORIGIN),
    openGraph: { siteName: SCHOOL_NAME, locale: 'en_NG', type: 'website' },
  };
}

export const viewport: Viewport = { themeColor: SITE_THEME_COLOUR };

export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteShell>{children}</SiteShell>;
}
