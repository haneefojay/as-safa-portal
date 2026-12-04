import { cn } from '@/lib/utils';

/**
 * TODO(content): placeholder shield until the school supplies its logo (Q16). Swap this one
 * component for the real artwork (an <Image> of the supplied file); every shell uses it.
 */
export function Crest({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 40 48"
      className={cn('h-10 w-auto shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path
        d="M20 1.5 37.5 7v15.6c0 11-7.3 19.4-17.5 23.9C9.8 42 2.5 33.6 2.5 22.6V7L20 1.5Z"
        className="fill-brand-700"
      />
      <path
        d="M20 5.6 33.7 9.9v12.7c0 8.9-5.7 15.9-13.7 19.8-8-3.9-13.7-10.9-13.7-19.8V9.9L20 5.6Z"
        className="fill-none stroke-brand-200"
        strokeWidth="1"
      />
      {/* Open book */}
      <path d="M11 20.5c3-1.2 6-1 9 .8v10.2c-3-1.8-6-2-9-.8V20.5Z" className="fill-white" />
      <path d="M29 20.5c-3-1.2-6-1-9 .8v10.2c3-1.8 6-2 9-.8V20.5Z" className="fill-brand-100" />
      {/* Rising sun line above the book */}
      <path
        d="M14.5 16.5a5.5 5.5 0 0 1 11 0"
        className="fill-none stroke-brand-500"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const SCHOOL_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? 'As-Safa Academy';
