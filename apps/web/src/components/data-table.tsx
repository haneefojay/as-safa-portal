'use client';

import {
  type ColumnDef,
  type OnChangeFn,
  type Row,
  type SortingState,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type * as React from 'react';
import { Pagination } from '@/components/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- generic names must match TanStack's declaration
  interface ColumnMeta<TData, TValue> {
    /** Plain-text column name, used as the label in stacked (card) mode. */
    label?: string;
    /** Numbers (scores, totals, counts) are right-aligned. */
    align?: 'left' | 'right';
    /** The column that titles each card in stacked mode (usually the name). */
    primary?: boolean;
    /** Leave this column out of the card (e.g. row actions shown elsewhere). */
    hideInCard?: boolean;
  }
}

/** Below this width the table becomes a list of cards (design system). */
export const STACKED_QUERY = '(max-width: 639.98px)';

type DataTableProps<TData> = {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  getRowId: (row: TData) => string;
  /** Accessible name: "Students in JSS2 A". */
  label: string;
  loading?: boolean;
  /** Rendered instead of rows when loading failed (use <ErrorState>). */
  error?: React.ReactNode;
  /** Rendered when there are no rows (use <EmptyState>). */
  empty?: React.ReactNode;
  /** Server-side sorting (ADR-0004 `sort=field|-field`). */
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  /** Server-side pagination (ADR-0004 list shape). */
  pagination?: { page: number; pageSize: number; total: number; noun?: string };
  onPageChange?: (page: number) => void;
  onRowClick?: (row: TData) => void;
  /** Force a layout (tests, print); otherwise follows the screen width. */
  layout?: 'auto' | 'table' | 'stacked';
  skeletonRows?: number;
  className?: string;
};

export function DataTable<TData>({
  columns,
  data,
  getRowId,
  label,
  loading = false,
  error,
  empty,
  sorting,
  onSortingChange,
  pagination,
  onPageChange,
  onRowClick,
  layout = 'auto',
  skeletonRows = 5,
  className,
}: DataTableProps<TData>) {
  const narrow = useMediaQuery(STACKED_QUERY, false);
  const stacked = layout === 'stacked' || (layout === 'auto' && narrow);

  // React Compiler is not enabled; TanStack Table's mutable instance is fine here.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    enableSortingRemoval: false,
    state: { sorting: sorting ?? [] },
    onSortingChange,
  });

  const rows = table.getRowModel().rows;
  let body: React.ReactNode;
  if (error) body = error;
  else if (!loading && rows.length === 0) body = empty ?? null;
  else if (stacked)
    body = (
      <StackedRows
        rows={rows}
        loading={loading}
        skeletonRows={skeletonRows}
        label={label}
        onRowClick={onRowClick}
      />
    );
  else body = null;

  return (
    <div className={cn('grid gap-2', className)} data-layout={stacked ? 'stacked' : 'table'}>
      {body ?? (
        <div className="overflow-x-auto rounded-md border border-line">
          <table
            className="w-full border-collapse text-left text-body"
            aria-label={label}
            aria-busy={loading || undefined}
          >
            <thead className="sticky top-0 z-10 bg-subtle">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id} className="border-b border-line">
                  {group.headers.map((header) => {
                    const meta = header.column.columnDef.meta;
                    const sorted = header.column.getIsSorted();
                    const canSort = header.column.getCanSort() && Boolean(onSortingChange);
                    const content = header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext());
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={
                          sorted === 'asc'
                            ? 'ascending'
                            : sorted === 'desc'
                              ? 'descending'
                              : undefined
                        }
                        className={cn(
                          'h-10 px-3 text-micro whitespace-nowrap text-ink-600 first:pl-4 last:pr-4',
                          meta?.align === 'right' && 'text-right',
                        )}
                      >
                        {canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              '-mx-1 inline-flex min-h-9 items-center gap-1 rounded-sm px-1 hover:text-ink-900',
                              meta?.align === 'right' && 'flex-row-reverse',
                            )}
                          >
                            {content}
                            {sorted === 'asc' ? (
                              <ArrowUp className="size-3.5" aria-hidden="true" />
                            ) : sorted === 'desc' ? (
                              <ArrowDown className="size-3.5" aria-hidden="true" />
                            ) : (
                              <ArrowUpDown className="size-3.5 opacity-50" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          content
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: skeletonRows }, (_, index) => (
                    <tr key={index} className="border-b border-line last:border-b-0">
                      {table.getVisibleLeafColumns().map((column) => (
                        <td key={column.id} className="h-12 px-3 first:pl-4 last:pr-4">
                          <Skeleton
                            className={cn(
                              'h-4',
                              column.columnDef.meta?.align === 'right' ? 'ml-auto w-10' : 'w-3/4',
                            )}
                          />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                      onKeyDown={
                        onRowClick
                          ? (event) => {
                              if (event.key === 'Enter' && event.target === event.currentTarget)
                                onRowClick(row.original);
                            }
                          : undefined
                      }
                      tabIndex={onRowClick ? 0 : undefined}
                      className={cn(
                        'border-b border-line transition-colors duration-150 last:border-b-0',
                        onRowClick && 'cursor-pointer hover:bg-brand-50 focus-visible:bg-brand-50',
                      )}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={cn(
                            'h-12 px-3 py-2 align-middle first:pl-4 last:pr-4',
                            cell.column.columnDef.meta?.align === 'right' &&
                              'text-right tabular-nums',
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
      {pagination && onPageChange && !error ? (
        <Pagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={pagination.total}
          noun={pagination.noun}
          onPageChange={onPageChange}
        />
      ) : null}
    </div>
  );
}

function StackedRows<TData>({
  rows,
  loading,
  skeletonRows,
  label,
  onRowClick,
}: {
  rows: Row<TData>[];
  loading: boolean;
  skeletonRows: number;
  label: string;
  onRowClick?: ((row: TData) => void) | undefined;
}) {
  if (loading) {
    return (
      <ul aria-label={label} aria-busy="true" className="grid gap-2">
        {Array.from({ length: skeletonRows }, (_, index) => (
          <li key={index} className="grid gap-2 rounded-md border border-line p-4">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul aria-label={label} className="grid gap-2">
      {rows.map((row) => {
        const cells = row.getVisibleCells();
        const primary = cells.find((cell) => cell.column.columnDef.meta?.primary) ?? cells[0];
        const rest = cells.filter(
          (cell) => cell !== primary && !cell.column.columnDef.meta?.hideInCard,
        );
        const content = (
          <>
            {primary ? (
              <div className="text-h3">
                {flexRender(primary.column.columnDef.cell, primary.getContext())}
              </div>
            ) : null}
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
              {rest.map((cell) => (
                <div key={cell.id} className="contents">
                  <dt className="text-ink-600">
                    {cell.column.columnDef.meta?.label ?? cell.column.id}
                  </dt>
                  <dd
                    className={cn(
                      'min-w-0 text-ink-900',
                      cell.column.columnDef.meta?.align === 'right' && 'tabular-nums',
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        );
        return (
          <li key={row.id}>
            {onRowClick ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => onRowClick(row.original)}
                onKeyDown={(event) => {
                  if (
                    (event.key === 'Enter' || event.key === ' ') &&
                    event.target === event.currentTarget
                  ) {
                    event.preventDefault();
                    onRowClick(row.original);
                  }
                }}
                className="block w-full rounded-md border border-line p-4 text-left transition-colors duration-150 hover:border-brand-500 hover:bg-brand-50"
              >
                {content}
              </div>
            ) : (
              <div className="rounded-md border border-line p-4">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
