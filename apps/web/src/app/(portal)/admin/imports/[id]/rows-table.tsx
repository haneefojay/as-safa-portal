'use client';

import type { ImportRow, ImportRowStatus, ImportType } from '@asafa/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { KEY_COLUMNS, ROW_STATUS_LABEL, formatRowError, rowName } from '@/lib/imports';

const STATUS_TONE: Record<ImportRowStatus, NonNullable<BadgeProps['tone']>> = {
  valid: 'brand',
  update: 'neutral',
  invalid: 'danger',
  duplicate: 'warning',
};

export function RowStatusBadge({ status }: { status: ImportRowStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{ROW_STATUS_LABEL[status]}</Badge>;
}

function Problems({ row }: { row: ImportRow }) {
  if (row.errors.length === 0 && row.warnings.length === 0) {
    return <span className="text-ink-600">None</span>;
  }
  return (
    <ul className="grid gap-1">
      {row.errors.map((error, index) => (
        // A duplicate is skipped, not wrong: its reason is not shown as an error.
        <li
          key={`e${index}`}
          className={row.status === 'invalid' ? 'text-danger-600' : 'text-ink-600'}
        >
          {formatRowError(error)}
        </li>
      ))}
      {row.warnings.map((warning, index) => (
        <li key={`w${index}`} className="text-ink-600">
          {warning}
        </li>
      ))}
    </ul>
  );
}

/** Preview columns: row number, name, the identifying columns, status and every problem. */
export function rowColumns(type: ImportType): ColumnDef<ImportRow, unknown>[] {
  return [
    {
      id: 'rowNumber',
      header: 'Row',
      meta: { align: 'right' },
      cell: ({ row }) => row.original.rowNumber,
    },
    {
      id: 'name',
      header: 'Name',
      meta: { primary: true },
      cell: ({ row }) => rowName(row.original) || <span className="text-ink-600">No name</span>,
    },
    ...KEY_COLUMNS[type].map((column): ColumnDef<ImportRow, unknown> => ({
      id: column.id,
      header: column.label,
      cell: ({ row }) =>
        row.original.cells[column.id] || <span className="text-ink-600">Empty</span>,
    })),
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => <RowStatusBadge status={row.original.status} />,
    },
    {
      id: 'problems',
      header: 'Problems',
      cell: ({ row }) => (
        <div className="text-small sm:min-w-56">
          <Problems row={row.original} />
        </div>
      ),
    },
  ];
}
