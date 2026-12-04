import type { ScoreComponent } from '@asafa/shared';
import { CircleAlert, CircleCheck, CircleDashed, CircleDot } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RowView } from './score-state';

export const COMPONENT_LABELS: Record<ScoreComponent, string> = {
  test1: 'Test 1',
  test2: 'Test 2',
  exam: 'Exam',
};

const STYLES = {
  invalid: { Icon: CircleAlert, tone: 'text-danger-600' },
  complete: { Icon: CircleCheck, tone: 'text-success-600' },
  partial: { Icon: CircleDot, tone: 'text-warning-600' },
  empty: { Icon: CircleDashed, tone: 'text-ink-600' },
} as const;

/** Row status in words and an icon, never colour alone. */
export function RowStatusText({ view, className }: { view: RowView; className?: string }) {
  const key = view.invalid ? 'invalid' : view.status;
  const { Icon, tone } = STYLES[key];
  const text =
    key === 'invalid'
      ? 'Needs fixing'
      : key === 'complete'
        ? 'Complete'
        : key === 'partial'
          ? `${view.entered} of 3`
          : 'Not entered';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-small whitespace-nowrap',
        tone,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {text}
    </span>
  );
}
