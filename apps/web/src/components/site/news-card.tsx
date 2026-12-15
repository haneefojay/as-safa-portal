import type { PublicNewsSummary } from '@asafa/shared';
import { Newspaper } from 'lucide-react';
import Link from 'next/link';
import { formatTimestampDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

/**
 * A news post in a list (Home, /news). The title is the link; the card is not a nested link
 * maze. Without a cover image the card shows a quiet navy panel rather than a stock photo.
 * `headingLevel`: 3 under a section heading (Home), 2 straight under the page's h1 (/news).
 */
export function NewsCard({
  post,
  className,
  headingLevel = 3,
}: {
  post: PublicNewsSummary;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article
      className={cn(
        'group relative grid content-start overflow-hidden rounded-lg border border-line bg-paper',
        className,
      )}
    >
      {post.coverImageUrl ? (
        // Resized WebP from the API (BE-8.1); next/image would only re-fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.coverImageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="aspect-[16/9] w-full object-cover"
        />
      ) : (
        <div aria-hidden="true" className="grid aspect-[16/9] place-items-center bg-brand-900">
          <Newspaper className="size-8 text-accent-500" />
        </div>
      )}
      <div className="grid gap-2 p-5">
        <time dateTime={post.publishedAt} className="text-small text-ink-600 tabular-nums">
          {formatTimestampDate(post.publishedAt)}
        </time>
        <Heading className="text-h3 text-brand-900">
          <Link
            href={`/news/${post.slug}`}
            className="outline-none after:absolute after:inset-0 after:rounded-[inherit] group-hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-600"
          >
            {post.title}
          </Link>
        </Heading>
        <p className="text-body text-ink-600">{post.excerpt}</p>
      </div>
    </article>
  );
}
