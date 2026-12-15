import type { NewsPost } from '@asafa/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { ApiError } from '@/lib/api-client';
import { apiServer } from '@/lib/api-server';
import { NewsEditor } from '../news-editor';

export const metadata: Metadata = { title: 'Edit news post' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadPost(id: string): Promise<NewsPost> {
  if (!UUID.test(id)) notFound();
  try {
    return await apiServer<NewsPost>(`/news/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}

/** FE-8.3: edit, publish, unpublish or delete one post. */
export default async function EditNewsPostPage({ params }: { params: Promise<{ id: string }> }) {
  const post = await loadPost((await params).id);
  return (
    <>
      <PageHeader
        title={post.title}
        context={
          <Link href="/admin/news" className="font-semibold text-brand-600 hover:underline">
            News
          </Link>
        }
        description={<StatusBadge status={post.status} />}
        actions={
          post.status === 'PUBLISHED' ? (
            <Link
              href={`/news/${post.slug}`}
              className="text-body font-semibold text-brand-600 underline-offset-4 hover:underline"
            >
              View on the website
            </Link>
          ) : undefined
        }
      />
      {/* Keyed by id and last change, so a refresh after publishing starts from the new state. */}
      <NewsEditor key={`${post.id}-${post.updatedAt}`} post={post} />
    </>
  );
}
