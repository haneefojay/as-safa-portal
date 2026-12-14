import type { MetadataRoute } from 'next';
import { siteEnv } from '@/env';
import { getPublicNews } from '@/lib/api-public';

// Rebuilt when news is published (the API revalidates /sitemap.xml) and at least hourly.
export const revalidate = 3600;

const STATIC_PAGES = ['/', '/about', '/academics', '/admissions', '/news', '/contact', '/privacy'];
/** The largest page the public news list serves. */
const PAGE_SIZE = 24;
/** A safety stop: 50 pages of 24 is far more news than a school publishes. */
const MAX_PAGES = 50;

/** FE-8.1: the website's pages and every published news post. Never the portal or /r/. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteEnv().APP_ORIGIN;
  const entries: MetadataRoute.Sitemap = STATIC_PAGES.map((path) => ({
    url: new URL(path, origin).toString(),
  }));

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const news = await getPublicNews(page, PAGE_SIZE);
    for (const post of news.items) {
      entries.push({
        url: new URL(`/news/${post.slug}`, origin).toString(),
        lastModified: post.updatedAt,
      });
    }
    if (page * PAGE_SIZE >= news.total) break;
  }
  return entries;
}
