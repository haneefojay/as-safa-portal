import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * The website's gold "Enquire" button (FE-8): navy text on gold, the one accent action per page.
 * Website only: `accent-*` exists inside [data-theme='site'] (site-theme.css), not in the portal.
 */
export function enquireButtonClasses(size: 'md' | 'lg' | 'sm' = 'md', className?: string) {
  return cn(
    buttonVariants({ size }),
    'bg-accent-500 text-brand-900 hover:bg-accent-600 active:bg-accent-600',
    className,
  );
}

/** Page width and side padding shared by every website section. */
export const containerClasses = 'mx-auto w-full max-w-[var(--content-max)] px-4 sm:px-6 lg:px-8';
