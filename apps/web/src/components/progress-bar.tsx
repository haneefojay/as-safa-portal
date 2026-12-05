import { cn } from '@/lib/utils';

type ProgressBarProps = {
  /** 0–100, rounded down by the API so 100 means done. */
  percent: number;
  /** Accessible name: "Scores entered for JSS2 A". */
  label: string;
  /** Visible text beside the bar, e.g. "140 of 144". */
  valueText?: string;
  className?: string;
};

/** A thin bar for how much of something is done. Complete turns green; colour is never the only cue. */
export function ProgressBar({ percent, label, valueText, className }: ProgressBarProps) {
  const value = Math.max(0, Math.min(100, Math.floor(percent)));
  const done = value >= 100;
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={valueText ? `${value}%, ${valueText}` : `${value}%`}
        className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-line"
      >
        <div
          className={cn('h-full rounded-full', done ? 'bg-success-600' : 'bg-brand-600')}
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-small font-semibold text-ink-900 tabular-nums">
        {value}%
      </span>
    </div>
  );
}
