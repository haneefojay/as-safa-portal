import Link from 'next/link';
import type * as React from 'react';
import { cn } from '@/lib/utils';

type StatTileProps = {
  /** What is counted: "Scores still missing". */
  label: string;
  value: React.ReactNode;
  /** Context under the number: "in 4 classes, First Term". */
  hint?: React.ReactNode;
  /** Where to act on the number. A tile nobody acts on should not exist (asafa-ui). */
  href?: string;
  className?: string;
};

/** A labelled number on a white tile. With `href` the whole tile opens the page that acts on it. */
export function StatTile({ label, value, hint, href, className }: StatTileProps) {
  const body = (
    <>
      <p className="text-small text-ink-600">{label}</p>
      <p className="mt-1 text-stat text-ink-900 tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-small text-ink-600">{hint}</p> : null}
    </>
  );
  const classes = cn('block rounded-lg border border-line bg-paper p-4 shadow-1 sm:p-5', className);

  return href ? (
    <Link
      href={href}
      className={cn(classes, 'transition-colors duration-150 hover:border-brand-500')}
    >
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}
