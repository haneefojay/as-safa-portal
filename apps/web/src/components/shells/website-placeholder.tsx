import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

/**
 * The website is paused until the school supplies its content (FE-8). Until then the home page
 * only points people to the portal. TODO(content): replace with the real home page in FE-8.
 */
export function WebsitePlaceholder() {
  return (
    <div className="mx-auto grid max-w-xl justify-items-start gap-4 px-4 py-16 lg:py-24">
      <h1 className="text-h1 text-ink-900">Our website is coming soon</h1>
      <p className="text-body text-ink-600">
        Students and staff can log in to the school portal to see results and report cards.
      </p>
      <Link href="/login" className={buttonVariants()}>
        Portal login
      </Link>
    </div>
  );
}
