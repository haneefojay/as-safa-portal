import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  info: { Icon: Info, box: 'border-info-600/25 bg-info-50', icon: 'text-info-600' },
  warning: {
    Icon: TriangleAlert,
    box: 'border-warning-600/30 bg-warning-50',
    icon: 'text-warning-600',
  },
  danger: { Icon: CircleAlert, box: 'border-danger-600/30 bg-danger-50', icon: 'text-danger-600' },
  success: {
    Icon: CircleCheck,
    box: 'border-success-600/30 bg-success-50',
    icon: 'text-success-600',
  },
} as const;

type NoticeProps = {
  tone?: keyof typeof TONES;
  /** What is wrong or worth knowing: "3 students have no class for 2026/2027". */
  title: string;
  /** Why it matters, in one or two sentences. */
  children?: React.ReactNode;
  /** One link or button that fixes it: "Assign classes". */
  action?: React.ReactNode;
  className?: string;
};

/**
 * A banner on a page that says what needs attention and links to the fix. Static content, so it
 * is not a live region; for the result of something the user just did, use a toast.
 */
export function Notice({ tone = 'info', title, children, action, className }: NoticeProps) {
  const { Icon, box, icon } = TONES[tone];
  return (
    <div className={cn('flex gap-3 rounded-lg border p-4', box, className)}>
      <Icon className={cn('mt-0.5 size-5 shrink-0', icon)} aria-hidden="true" />
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="font-semibold text-ink-900">{title}</p>
        {children ? <div className="text-small text-ink-600">{children}</div> : null}
        {action ? <div className="mt-1.5">{action}</div> : null}
      </div>
    </div>
  );
}
