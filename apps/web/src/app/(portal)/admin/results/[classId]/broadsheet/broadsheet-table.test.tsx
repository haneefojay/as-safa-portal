import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failBand } from './broadsheet';
import { BroadsheetTable } from './broadsheet-table';
import { DEFAULT_BANDS, ss1Broadsheet } from './fixtures';

const fail = failBand(DEFAULT_BANDS);

function rowFor(name: string) {
  return screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr') as HTMLElement;
}

describe('BroadsheetTable', () => {
  it('shows one row per student, in position order, with total, average and position', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet()} sort="position" fail={fail} />);
    const body = screen.getAllByRole('rowgroup')[1] as HTMLElement;
    const rows = within(body).getAllByRole('row');
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Okafor, Chidinma GraceASA/2026/101',
      'Adeyemi, TobiASA/2026/103',
      'Bello, AishaASA/2026/102',
      'Musa, IbrahimASA/2026/104',
    ]);
    const okafor = within(rows[0] as HTMLElement).getAllByRole('cell');
    expect(okafor.slice(-3).map((c) => c.textContent)).toEqual(['160', '80.00', '1st']);
    // Musa has an incomplete subject: no position.
    expect(
      within(rows[3] as HTMLElement)
        .getAllByRole('cell')
        .at(-1),
    ).toHaveTextContent('—');
  });

  it('leaves a subject the student does not offer empty, and marks incomplete ones', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet()} sort="name" fail={fail} />);
    const okafor = within(rowFor('Okafor')).getAllByRole('cell');
    expect(okafor[2]).toHaveTextContent('Not offered');
    expect(okafor[2]).not.toHaveTextContent('0');
    const musa = within(rowFor('Musa')).getAllByRole('cell');
    expect(musa[1]).toHaveTextContent('—Not complete');
  });

  it('tints totals in the fail band and says so in words', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet()} sort="name" fail={fail} />);
    const bello = within(rowFor('Bello')).getAllByRole('cell');
    expect(bello[0]).toHaveTextContent('35F (below the pass mark)');
    expect(bello[0]).toHaveClass('bg-danger-50');
    expect(bello[1]).not.toHaveClass('bg-danger-50');
  });

  it('highlights nothing when the level has no bands', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet()} sort="name" fail={null} />);
    expect(screen.queryByText(/below the pass mark/)).not.toBeInTheDocument();
  });

  it('adds class average, highest and lowest per subject in the footer', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet()} sort="name" fail={fail} />);
    const footer = screen.getAllByRole('rowgroup')[2] as HTMLElement;
    const average = within(footer).getByRole('row', { name: /Class average/ });
    expect(
      within(average)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['61.50', '64.33', '58.00', '', '62.00', '']);
    const highest = within(footer).getByRole('row', { name: /Highest/ });
    expect(within(highest).getAllByRole('cell')[0]).toHaveTextContent('88');
  });

  it('shows Test 1, Test 2 and Exam under each subject when asked, with ABS', () => {
    render(<BroadsheetTable broadsheet={ss1Broadsheet('components')} sort="name" fail={fail} />);
    expect(screen.getByRole('columnheader', { name: 'Mathematics' })).toHaveAttribute(
      'colspan',
      '4',
    );
    expect(screen.getByRole('columnheader', { name: 'English Language Test 2' })).toBeVisible();
    const okafor = within(rowFor('Okafor')).getAllByRole('cell');
    // Mathematics: 18 17 53 88; English: 15 ABS 57 72; Agricultural Science not offered.
    expect(okafor.slice(0, 8).map((c) => c.textContent)).toEqual([
      '18',
      '17',
      '53',
      '88A',
      '15',
      'ABS',
      '57',
      '72A',
    ]);
    expect(okafor[8]).toHaveAttribute('colspan', '4');
    // An incomplete subject shows its entered parts and dashes.
    const musa = within(rowFor('Musa')).getAllByRole('cell');
    expect(musa.slice(4, 8).map((c) => c.textContent)).toEqual(['12', '—', '—', '—Not complete']);
  });
});
