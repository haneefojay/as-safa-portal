import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto grid max-w-xl gap-3 px-4 py-20">
      <h1 className="text-h1">Page not found</h1>
      <p className="text-body text-ink-600">
        The link may be wrong, or the page has moved. Check the address or go back to the start.
      </p>
      <div>
        <Link href="/" className={buttonVariants({ variant: 'secondary' })}>
          Go to the home page
        </Link>
      </div>
    </main>
  );
}
