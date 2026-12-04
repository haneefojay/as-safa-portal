import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type StepIndicatorProps = {
  /** The steps in order: ["Upload", "Review", "Done"]. */
  steps: readonly string[];
  /** Index of the current step. Earlier steps show as done. */
  current: number;
  /** Accessible name: "Import steps". */
  label: string;
  className?: string;
};

/**
 * Where the user is in a short, fixed sequence (the import wizard). Numbered because the content
 * is a real sequence; done steps get a tick, the current one `aria-current="step"`.
 */
export function StepIndicator({ steps, current, label, className }: StepIndicatorProps) {
  return (
    <nav aria-label={label} className={className}>
      <ol className="flex items-center gap-2 sm:gap-3">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step}
              aria-current={active ? 'step' : undefined}
              className="flex min-w-0 items-center gap-2 sm:gap-3"
            >
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-px w-4 shrink-0 sm:w-8',
                    done || active ? 'bg-brand-600' : 'bg-line-strong/50',
                  )}
                />
              ) : null}
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-small font-semibold tabular-nums',
                  active && 'bg-brand-600 text-white',
                  done && 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200',
                  !done && !active && 'bg-paper text-ink-600 ring-1 ring-inset ring-line-strong/50',
                )}
              >
                {done ? <Check className="size-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'truncate text-small',
                  active ? 'font-semibold text-ink-900' : 'text-ink-600',
                )}
              >
                {step}
                {done ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
