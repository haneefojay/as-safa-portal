import { type AuditChange, auditChanges } from '@/lib/audit';
import { cn } from '@/lib/utils';

type AuditDiffProps = {
  entry: { action: string; before: unknown; after: unknown };
  className?: string;
};

function Change({ change }: { change: AuditChange }) {
  if (!change.changed) {
    return (
      <>
        <span className="text-ink-600">{change.after}</span>
        <span className="sr-only"> (no change)</span>
      </>
    );
  }
  if (!change.before) return <span className="font-semibold text-ink-900">{change.after}</span>;
  if (!change.after) {
    return (
      <>
        <span className="text-ink-600 line-through">{change.before}</span>
        <span className="sr-only"> (removed)</span>
      </>
    );
  }
  return (
    <>
      <span className="text-ink-600">{change.before}</span>
      <span aria-hidden="true" className="px-1 text-ink-400">
        →
      </span>
      <span className="sr-only"> changed to </span>
      <span className="font-semibold text-ink-900">{change.after}</span>
    </>
  );
}

/**
 * An audit entry's before and after as readable lines: "Test 1 12 → 15". A `score.changed` entry
 * shows all three components so the whole score is visible, with unchanged ones dimmed.
 */
export function AuditDiff({ entry, className }: AuditDiffProps) {
  const changes = auditChanges(entry);
  if (changes.length === 0) {
    return (
      <span className="text-ink-400">
        <span aria-hidden="true">–</span>
        <span className="sr-only">No details recorded</span>
      </span>
    );
  }
  return (
    <dl className={cn('grid gap-0.5 text-small', className)}>
      {changes.map((change) => (
        <div key={change.label} className="flex flex-wrap gap-x-1.5">
          <dt className="text-ink-600">{change.label}:</dt>
          <dd className="break-words tabular-nums">
            <Change change={change} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
