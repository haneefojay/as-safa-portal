import type { Metadata } from 'next';
import Link from 'next/link';
import { NewsCard } from '@/components/site/news-card';
import { PageIntro, Section } from '@/components/site/section';
import { buttonVariants } from '@/components/ui/button';
import { getPublicNews } from '@/lib/api-public';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'News',
  description: 'News and events from As-Safa Academy, Agbara-Igbesa.',
  alternates: { canonical: '/news' },
};

type NewsPageProps = { searchParams: Promise<{ page?: string | string[] }> };

/**
 * FE-8.1 News list, newest first. `?page=` makes the page dynamic, but its data comes from the
 * Next.js data cache (5 minutes, and cleared when a post is published), so it stays fast.
 */
export default async function NewsPage({ searchParams }: NewsPageProps) {
  const raw = (await searchParams).page;
  const requested = Number(Array.isArray(raw) ? raw[0] : raw);
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;
  const news = await getPublicNews(page);
  const pages = Math.max(1, Math.ceil(news.total / news.pageSize));

  return (
    <>
      <PageIntro title="News" intro="News and events from the school." />
      <Section>
        {news.items.length === 0 ? (
          <p className="text-control text-ink-600">
            {page > 1 ? 'There are no more posts.' : 'News from the school will appear here.'}
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {news.items.map((post) => (
              <NewsCard key={post.slug} post={post} headingLevel={2} />
            ))}
          </div>
        )}
        {pages > 1 ? (
          <nav aria-label="News pages" className="mt-10 flex items-center justify-between gap-3">
            {page > 1 ? (
              <Link
                href={page === 2 ? '/news' : `/news?page=${page - 1}`}
                className={buttonVariants({ variant: 'secondary' })}
              >
                Newer posts
              </Link>
            ) : (
              <span />
            )}
            <p className="text-small text-ink-600 tabular-nums">
              Page {Math.min(page, pages)} of {pages}
            </p>
            {page < pages ? (
              <Link
                href={`/news?page=${page + 1}`}
                className={cn(buttonVariants({ variant: 'secondary' }))}
              >
                Older posts
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </Section>
    </>
  );
}
