import { Skeleton } from '@/components/ui/skeleton';

/** Shaped like the broadsheet: header, controls, then a grid of rows. */
export default function BroadsheetLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-6">
      <span className="sr-only">Loading the broadsheet</span>
      <div className="grid gap-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-11 w-56 rounded-lg" />
        <Skeleton className="h-11 w-44 rounded-lg" />
      </div>
      <div className="grid gap-2 rounded-lg border border-line bg-paper p-3">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
