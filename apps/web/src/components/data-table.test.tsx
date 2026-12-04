import type { ColumnDef } from '@tanstack/react-table';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from './data-table';

type Student = { id: string; name: string; admissionNumber: string; average: number };

const students: Student[] = [
  { id: '1', name: 'Bello, Aisha', admissionNumber: 'ASA/2026/0142', average: 78.4 },
  { id: '2', name: 'Okafor, Chinedu', admissionNumber: 'ASA/2026/0157', average: 64.1 },
];

const columns: ColumnDef<Student, unknown>[] = [
  { accessorKey: 'name', header: 'Name', meta: { label: 'Name', primary: true } },
  {
    accessorKey: 'admissionNumber',
    header: 'Admission Number',
    meta: { label: 'Admission Number' },
  },
  { accessorKey: 'average', header: 'Average', meta: { label: 'Average', align: 'right' } },
];

describe('DataTable', () => {
  it('renders cards for phones and a table for wider screens, switched by CSS', () => {
    render(<DataTable columns={columns} data={students} getRowId={(s) => s.id} label="Students" />);
    // Both exist in the HTML, so the first paint on a phone is already cards (no layout jump).
    const list = screen.getByRole('list', { name: 'Students' });
    expect(list).toHaveClass('sm:hidden');
    const table = screen.getByRole('table', { name: 'Students' });
    expect(table.parentElement).toHaveClass('hidden', 'sm:block');
  });

  it('right-aligns numbers in the table', () => {
    render(
      <DataTable
        columns={columns}
        data={students}
        getRowId={(s) => s.id}
        label="Students"
        layout="table"
      />,
    );
    const table = screen.getByRole('table', { name: 'Students' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByRole('cell', { name: '78.4' })).toHaveClass('text-right');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('stacked mode shows one card per row with labelled values', () => {
    render(
      <DataTable
        columns={columns}
        data={students}
        getRowId={(s) => s.id}
        label="Students"
        layout="stacked"
      />,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: 'Students' })).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const first = cards[0] as HTMLElement;
    expect(within(first).getByText('Admission Number')).toBeInTheDocument();
    expect(within(first).getByText('ASA/2026/0142')).toBeInTheDocument();
  });

  it('shows the empty state when there are no rows', () => {
    render(
      <DataTable
        columns={columns}
        data={[]}
        getRowId={(s) => s.id}
        label="Students"
        empty={<p>No students in JSS2 A yet.</p>}
      />,
    );
    expect(screen.getByText('No students in JSS2 A yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('makes the primary cell a real link to the row page', () => {
    render(
      <DataTable
        columns={columns}
        data={students}
        getRowId={(s) => s.id}
        label="Students"
        layout="table"
        getRowHref={(s) => `/admin/students/${s.id}`}
      />,
    );
    expect(screen.getByRole('link', { name: 'Bello, Aisha' })).toHaveAttribute(
      'href',
      '/admin/students/1',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});
