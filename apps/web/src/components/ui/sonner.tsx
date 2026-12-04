'use client';

import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * Toasts: bottom-centre on phones (above the tab bar), bottom-right on desktop. Sonner renders
 * an aria-live region, so screen readers hear each toast.
 */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-right"
      offset={16}
      mobileOffset={{ bottom: 88 }}
      gap={8}
      icons={{
        success: <CircleCheck className="size-5 text-success-600" aria-hidden="true" />,
        error: <CircleAlert className="size-5 text-danger-600" aria-hidden="true" />,
        warning: <TriangleAlert className="size-5 text-warning-600" aria-hidden="true" />,
        info: <Info className="size-5 text-brand-600" aria-hidden="true" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-start gap-3 rounded-md border border-line bg-paper p-4 text-body text-ink-900 shadow-2 sm:w-[22rem]',
          title: 'font-semibold',
          description: 'text-small text-ink-600',
          actionButton:
            'ml-auto inline-flex min-h-11 shrink-0 items-center rounded-sm px-3 text-small font-semibold text-brand-700 hover:bg-brand-50',
          cancelButton:
            'inline-flex min-h-11 shrink-0 items-center rounded-sm px-3 text-small text-ink-600 hover:bg-subtle',
        },
      }}
      {...props}
    />
  );
}

export { toast } from 'sonner';
