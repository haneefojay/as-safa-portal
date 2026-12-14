import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Markdown } from '@/components/site/markdown';
import { containerClasses, enquireButtonClasses } from '@/components/site/styles';
import { getPublicNewsPost } from '@/lib/api-public';
import { formatTimestampDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

// ISR: each post is built on its first visit, then kept until it changes (/api/revalidate) or
// for 5 minutes at most.
export const revalidate = 300;

export function generateStaticParams(): { slug: string }[] {
  return [];
}

type PostPageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const post = await getPublicNewsPost((await params).slug);
  if (!post) return { title: 'Page not found' };
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/news/${post.slug}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.excerpt,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      ...(post.coverImageUrl ? { images: [post.coverImageUrl] } : {}),
    },
  };
}

/** FE-8.1 a published news post. Drafts and unknown slugs 404 (the API returns 404 for both). */
export default async function NewsPostPage({ params }: PostPageProps) {
  const post = await getPublicNewsPost((await params).slug);
  if (!post) notFound();

  return (
    <article>
      <header className="border-b border-line">
        <div className={cn(containerClasses, 'grid max-w-4xl gap-4 py-10 lg:py-14')}>
          <Link
            href="/news"
            className="inline-flex min-h-11 w-fit items-center text-body font-semibold text-brand-600 underline-offset-4 hover:underline"
          >
            All news
          </Link>
          <h1 className="text-display font-bold text-brand-900">{post.title}</h1>
          <p className="text-control text-ink-600">{post.excerpt}</p>
          <time dateTime={post.publishedAt} className="text-small text-ink-600 tabular-nums">
            {formatTimestampDate(post.publishedAt)}
          </time>
        </div>
      </header>
      <div className={cn(containerClasses, 'grid max-w-4xl gap-8 py-10 lg:py-14')}>
        {post.coverImageUrl ? (
          // Resized WebP from the API (BE-8.1).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.coverImageUrl}
            alt=""
            fetchPriority="high"
            className="aspect-[16/9] w-full rounded-lg object-cover"
          />
        ) : null}
        <Markdown>{post.body}</Markdown>
        <div className="mt-4 grid justify-items-start gap-3 border-t border-line pt-8">
          <p className="text-control text-ink-900">Thinking of joining the school?</p>
          <Link href="/admissions#enquire" className={enquireButtonClasses()}>
            Enquire about admission
          </Link>
        </div>
      </div>
    </article>
  );
}
