import type * as React from 'react';
import { cn } from '@/lib/utils';

/** White surface on the grey canvas for a group of related content. */
export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('rounded-lg border border-line bg-paper shadow-1', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5',
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-h3', className)} {...props} />;
}

/**
 * Small-capitals title for a settings-style card ("GRADING SCALE"), with a CardDescription under
 * it saying what the card is for. Use for cards of settings or facts, not above every heading.
 */
export function CardLabel({ className, ...props }: React.ComponentProps<'h2'>) {
  return (
    <h2
      className={cn('text-micro tracking-[0.06em] text-ink-600 uppercase', className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('text-small text-ink-600', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('px-4 py-4 sm:px-6 sm:py-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-6',
        className,
      )}
      {...props}
    />
  );
}
