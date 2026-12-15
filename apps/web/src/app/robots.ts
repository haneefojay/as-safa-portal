import type { MetadataRoute } from 'next';
import { siteEnv } from '@/env';

/**
 * FE-8.1. The portal, the parent results links and the API are not for search engines (the
 * parent page also sends `X-Robots-Tag: noindex`, next.config.ts).
 */
export default function robots(): MetadataRoute.Robots {
  const origin = siteEnv().APP_ORIGIN;
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/r/', '/admin', '/teacher', '/student', '/login', '/change-password', '/api/'],
    },
    sitemap: new URL('/sitemap.xml', origin).toString(),
  };
}
