import 'server-only';
import {
  type PublicNewsList,
  type PublicNewsPost,
  type PublicSchool,
  PUBLIC_NEWS_PAGE_SIZE,
} from '@asafa/shared';
import { cache } from 'react';
import { siteEnv } from '@/env';

/**
 * Website data (FE-8). Unlike `apiServer`, these calls send no cookie and use the Next.js data
 * cache, so website pages can be static and revalidated (ISR) instead of rendered per request.
 * The API tells Next.js when news changes (`/api/revalidate`); the timers below are the fallback.
 */

/** School details change rarely (Settings); news also revalidates on demand when published. */
export const SCHOOL_REVALIDATE_SECONDS = 300;
export const NEWS_REVALIDATE_SECONDS = 300;

/** Null on 404; throws on any other failure. */
async function apiPublic<T>(path: string, revalidate: number): Promise<T | null> {
  const url = `${siteEnv().API_INTERNAL_URL}/api/v1${path}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    next: { revalidate },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GET ${path} failed with ${response.status}`);
  return (await response.json()) as T;
}

/**
 * School name, motto, address, phone and logo from Settings. Null when the API cannot be reached
 * (a build without the API, an outage): pages then use the built-in name and fill in on the next
 * revalidation.
 */
export const getSiteSchool = cache(async (): Promise<PublicSchool | null> => {
  try {
    return await apiPublic<PublicSchool>('/public/school', SCHOOL_REVALIDATE_SECONDS);
  } catch {
    return null;
  }
});

const NO_NEWS: PublicNewsList = { items: [], page: 1, pageSize: PUBLIC_NEWS_PAGE_SIZE, total: 0 };

/** Published posts, newest first. Empty when the API cannot be reached (see getSiteSchool). */
export async function getPublicNews(
  page = 1,
  pageSize = PUBLIC_NEWS_PAGE_SIZE,
): Promise<PublicNewsList> {
  try {
    const list = await apiPublic<PublicNewsList>(
      `/public/news?page=${page}&pageSize=${pageSize}`,
      NEWS_REVALIDATE_SECONDS,
    );
    return list ?? NO_NEWS;
  } catch {
    return { ...NO_NEWS, page, pageSize };
  }
}

/** One published post; null for a draft, an unknown slug or a malformed one (the page 404s). */
export const getPublicNewsPost = cache(async (slug: string): Promise<PublicNewsPost | null> => {
  if (!/^[a-z0-9-]{1,140}$/.test(slug)) return null;
  return apiPublic<PublicNewsPost>(`/public/news/${slug}`, NEWS_REVALIDATE_SECONDS);
});
