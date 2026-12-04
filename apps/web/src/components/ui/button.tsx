import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md',
    'font-semibold transition-[background-color,border-color,color,box-shadow] duration-150 ease-out select-none',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        // One primary per screen (design system).
        // Solid buttons carry a darker bottom edge (shadow-press) so they read as pressable.
        primary:
          'bg-brand-600 text-white shadow-press hover:bg-brand-700 active:bg-brand-800 active:shadow-none',
        secondary:
          'border border-line bg-paper text-ink-900 shadow-press-light hover:border-line-strong hover:bg-subtle active:shadow-none',
        ghost: 'text-ink-900 hover:bg-brand-50 hover:text-brand-800',
        destructive: 'bg-danger-600 text-white shadow-press hover:bg-danger-700 active:shadow-none',
        link: 'h-auto px-0 text-brand-600 underline-offset-4 hover:underline',
      },
      size: {
        md: 'h-11 px-4 text-body',
        // Single main action of a form, e.g. "Log in".
        lg: 'h-12 px-5 text-control',
        // Dense toolbars and table rows with a mouse only; touch screens keep 44 px targets.
        sm: 'h-11 px-3 text-small pointer-fine:h-9',
        icon: 'size-11',
      },
      block: {
        true: 'w-full',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Shows a spinner, keeps the button's width and blocks clicks. */
    loading?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  disabled,
  children,
  type,
  onClick,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, block }), className);

  if (asChild) {
    return (
      <Slot.Root className={classes} onClick={onClick} {...props}>
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled}
      // Not `disabled` while loading: that would drop keyboard focus to <body>.
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      {loading ? (
        <>
          <span className="invisible inline-flex items-center gap-2">{children}</span>
          <span className="absolute inset-0 inline-flex items-center justify-center">
            <LoaderCircle className="animate-spin" aria-hidden="true" />
            <span className="sr-only">Working</span>
          </span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
