import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { NewsEditor } from '../news-editor';

export const metadata: Metadata = { title: 'New news post' };

/** FE-8.3: a new post, saved as a draft first. */
export default function NewNewsPostPage() {
  return (
    <>
      <PageHeader
        title="New post"
        context={
          <Link href="/admin/news" className="font-semibold text-brand-600 hover:underline">
            News
          </Link>
        }
        description="Save it as a draft, check the preview, then publish it on the website."
      />
      <NewsEditor post={null} />
    </>
  );
}
