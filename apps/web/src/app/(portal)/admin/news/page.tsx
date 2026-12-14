import { Newspaper, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { NewsList } from './news-list';

export const metadata: Metadata = { title: 'News' };

/** FE-8.3: website news, drafts included. Admins and the Super Admin write and publish (Q20). */
export default function NewsPage() {
  return (
    <>
      <PageHeader
        title="News"
        icon={<Newspaper />}
        description="Posts for the school website. Drafts stay here until you publish them."
        actions={
          <Button asChild>
            <Link href="/admin/news/new">
              <Plus aria-hidden="true" />
              New post
            </Link>
          </Button>
        }
      />
      <NewsList />
    </>
  );
}
