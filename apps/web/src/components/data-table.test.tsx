import type { ColumnDef } from '@tanstack/react-table';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function mockScreenWidth(width: number) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      const max = /max-width:\s*([\d.]+)px/.exec(query);
      const matches = max ? width <= Number(max[1]) : false;
      return {
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DataTable', () => {
  it('renders a table with right-aligned numbers above 640 px', () => {
    mockScreenWidth(1280);
    render(<DataTable columns={columns} data={students} getRowId={(s) => s.id} label="Students" />);
    const table = screen.getByRole('table', { name: 'Students' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByRole('cell', { name: '78.4' })).toHaveClass('text-right');
  });

  it('stacks rows as cards below 640 px', () => {
    mockScreenWidth(360);
    render(<DataTable columns={columns} data={students} getRowId={(s) => s.id} label="Students" />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Students' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(within(cards[0] as HTMLElement).getByText('Admission Number')).toBeInTheDocument();
    expect(within(cards[0] as HTMLElement).getByText('ASA/2026/0142')).toBeInTheDocument();
  });

  it('shows the empty state when there are no rows', () => {
    mockScreenWidth(1280);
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
  });

  it('opens a row with click or Enter', async () => {
    mockScreenWidth(1280);
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        data={students}
        getRowId={(s) => s.id}
        label="Students"
        onRowClick={onRowClick}
      />,
    );
    const rows = screen.getAllByRole('row');
    await userEvent.click(rows[1] as HTMLElement);
    expect(onRowClick).toHaveBeenLastCalledWith(students[0]);
    (rows[2] as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenLastCalledWith(students[1]);
  });
});
