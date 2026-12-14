import Link from 'next/link';
import { containerClasses } from '@/components/site/styles';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Website 404 inside the site frame: a news post that is unpublished or never existed. */
export default function SiteNotFound() {
  return (
    <div
      className={cn(containerClasses, 'grid max-w-2xl justify-items-start gap-4 py-16 lg:py-24')}
    >
      <span aria-hidden="true" className="block h-1 w-10 rounded-full bg-accent-500" />
      <h1 className="text-h1 text-brand-900">Page not found</h1>
      <p className="text-body text-ink-600">
        The link may be wrong, or the page has been taken down. Try the home page or the latest
        news.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" className={buttonVariants()}>
          Go to the home page
        </Link>
        <Link href="/news" className={buttonVariants({ variant: 'secondary' })}>
          Latest news
        </Link>
      </div>
    </div>
  );
}
