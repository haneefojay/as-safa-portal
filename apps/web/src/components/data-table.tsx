'use client';

import {
  type Cell,
  type ColumnDef,
  type OnChangeFn,
  type Row,
  type SortingState,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { Pagination } from '@/components/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- generic names must match TanStack's declaration
  interface ColumnMeta<TData, TValue> {
    /** Plain-text column name, used as the label in stacked (card) mode. */
    label?: string;
    /** Numbers (scores, totals, counts) are right-aligned. */
    align?: 'left' | 'right';
    /** The column that names the row: titles each card and carries the row link. */
    primary?: boolean;
    /** Leave this column out of the card (e.g. row actions shown elsewhere). */
    hideInCard?: boolean;
  }
}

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
  /**
   * Makes each row open a page. The primary cell becomes a real link stretched over the row, so
   * Ctrl-click, middle-click and screen readers all work. Other interactive cells must add
   * `relative z-10` to sit above it.
   */
  getRowHref?: (row: TData) => string;
  /**
   * `auto`: cards below 640 px, a table above, switched by CSS so the first paint on a phone is
   * already cards. `table` / `stacked` force one layout (print, tests).
   */
  layout?: 'auto' | 'table' | 'stacked';
  skeletonRows?: number;
  className?: string;
};

function columnLabel<TData>(cell: Cell<TData, unknown>): string {
  const { meta, header } = cell.column.columnDef;
  if (meta?.label) return meta.label;
  return typeof header === 'string' ? header : '';
}

function primaryCell<TData>(row: Row<TData>): Cell<TData, unknown> | undefined {
  const cells = row.getVisibleCells();
  return cells.find((cell) => cell.column.columnDef.meta?.primary) ?? cells[0];
}

/** Link stretched over its row or card with `after:inset-0`; focus ring drawn on the stretch. */
const stretchedLinkClasses =
  'font-semibold text-ink-900 outline-none after:absolute after:inset-0 after:rounded-[inherit] hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand-600';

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
  getRowHref,
  layout = 'auto',
  skeletonRows = 5,
  className,
}: DataTableProps<TData>) {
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
  const showCards = layout !== 'table';
  const showTable = layout !== 'stacked';

  let body: React.ReactNode;
  if (error) {
    body = error;
  } else if (!loading && rows.length === 0) {
    body = empty ?? null;
  } else {
    body = (
      <>
        {showCards ? (
          <StackedRows
            rows={rows}
            loading={loading}
            skeletonRows={skeletonRows}
            label={label}
            getRowHref={getRowHref}
            className={layout === 'auto' ? 'sm:hidden' : undefined}
          />
        ) : null}
        {showTable ? (
          <div
            className={cn(
              'rounded-lg border border-line bg-paper shadow-1',
              layout === 'auto' && 'hidden sm:block',
            )}
          >
            <table
              className="w-full border-separate border-spacing-0 text-left text-body"
              aria-label={label}
              aria-busy={loading || undefined}
            >
              {/* Sticky under the phone/tablet top bar (56 px), at the top on desktop. */}
              <thead className="sticky top-14 z-10 lg:top-0">
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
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
                            'h-10 border-b border-line bg-subtle px-3 text-micro whitespace-nowrap text-ink-600 first:rounded-tl-lg first:pl-4 last:rounded-tr-lg last:pr-4',
                            meta?.align === 'right' && 'text-right',
                          )}
                        >
                          {canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className={cn(
                                '-mx-1 inline-flex min-h-11 items-center gap-1 rounded-sm px-1 hover:text-ink-900 pointer-fine:min-h-9',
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
                      <tr key={index}>
                        {table.getVisibleLeafColumns().map((column) => (
                          <td
                            key={column.id}
                            className="h-12 border-b border-line px-3 first:pl-4 last:pr-4"
                          >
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
                  : rows.map((row) => {
                      const href = getRowHref?.(row.original);
                      const primary = primaryCell(row);
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            'transition-colors duration-150 [&:last-child>td]:border-b-0',
                            href && 'relative hover:bg-brand-50',
                          )}
                        >
                          {row.getVisibleCells().map((cell) => {
                            const content = flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            );
                            return (
                              <td
                                key={cell.id}
                                className={cn(
                                  'h-12 border-b border-line px-3 py-2 align-middle first:pl-4 last:pr-4',
                                  cell.column.columnDef.meta?.align === 'right' &&
                                    'text-right tabular-nums',
                                )}
                              >
                                {href && cell === primary ? (
                                  <Link href={href} className={stretchedLinkClasses}>
                                    {content}
                                  </Link>
                                ) : (
                                  content
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className={cn('grid gap-2', className)}>
      {body}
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
  getRowHref,
  className,
}: {
  rows: Row<TData>[];
  loading: boolean;
  skeletonRows: number;
  label: string;
  getRowHref?: ((row: TData) => string) | undefined;
  className?: string | undefined;
}) {
  if (loading) {
    return (
      <ul aria-label={label} aria-busy="true" className={cn('grid gap-2', className)}>
        {Array.from({ length: skeletonRows }, (_, index) => (
          <li
            key={index}
            className="grid gap-2 rounded-lg border border-line bg-paper p-4 shadow-1"
          >
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul aria-label={label} className={cn('grid gap-2', className)}>
      {rows.map((row) => {
        const href = getRowHref?.(row.original);
        const primary = primaryCell(row);
        const rest = row
          .getVisibleCells()
          .filter((cell) => cell !== primary && !cell.column.columnDef.meta?.hideInCard);
        const title = primary
          ? flexRender(primary.column.columnDef.cell, primary.getContext())
          : null;
        return (
          <li
            key={row.id}
            className={cn(
              'relative rounded-lg border border-line bg-paper p-4 shadow-1',
              href && 'transition-colors duration-150 hover:border-brand-500 hover:bg-brand-50',
            )}
          >
            <div className="text-h3">
              {href ? (
                <Link href={href} className={stretchedLinkClasses}>
                  {title}
                </Link>
              ) : (
                title
              )}
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
              {rest.map((cell) => (
                <div key={cell.id} className="contents">
                  <dt className="text-ink-600">{columnLabel(cell)}</dt>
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
          </li>
        );
      })}
    </ul>
  );
}
