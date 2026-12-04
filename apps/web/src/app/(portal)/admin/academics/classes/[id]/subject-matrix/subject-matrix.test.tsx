import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { ids, ss1Matrix } from './fixtures';
import { SubjectMatrix } from './subject-matrix';

vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function setWidth(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('SubjectMatrix', () => {
  beforeEach(() => setWidth(true));
  afterEach(() => vi.unstubAllGlobals());

  it('blocks saving while a student has two subjects from one group', async () => {
    const save = vi.fn();
    render(<SubjectMatrix matrix={ss1Matrix()} save={save} />);

    // Aisha already offers Agricultural Science; Fishery is in the same choose-one group.
    await userEvent.click(screen.getByRole('checkbox', { name: 'Fishery for Aisha Bello' }));

    const row = screen.getByText('Bello, Aisha').closest('tr')!;
    expect(
      within(row).getByText('Choose only one of Agricultural Science, Fishery.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save subjects' })).toBeDisabled();

    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Agricultural Science for Aisha Bello' }),
    );
    expect(within(row).queryByText(/Choose only one/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save subjects' })).toBeEnabled();
  });

  it('copies last session and saves only the changed rows', async () => {
    const matrix = ss1Matrix();
    const save = vi.fn((payload: { rows: { enrollmentId: string; subjectIds: string[] }[] }) =>
      Promise.resolve({
        ...matrix,
        rows: matrix.rows.map((row) => ({
          ...row,
          subjectIds:
            payload.rows.find((r) => r.enrollmentId === row.enrollmentId)?.subjectIds ??
            row.subjectIds,
        })),
      }),
    );
    const onDirtyChange = vi.fn();
    render(<SubjectMatrix matrix={matrix} save={save} onDirtyChange={onDirtyChange} />);

    await userEvent.click(
      screen.getByRole('button', { name: /Copy previous session’s subjects for Tunde Okafor/ }),
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save subjects' }));

    expect(save).toHaveBeenCalledWith({
      sessionId: ids.session,
      rows: [{ enrollmentId: ids.tunde, subjectIds: [ids.english, ids.maths, ids.fishery] }],
      force: false,
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it('marks the row the API refuses and keeps the edits', async () => {
    const save = vi.fn(() =>
      Promise.reject(
        new ApiError({
          status: 400,
          code: 'VALIDATION_FAILED',
          message: 'Check the highlighted rows.',
          details: [{ path: ['rows', 0, 'subjectIds'], message: 'Mathematics is not offered.' }],
        }),
      ),
    );
    render(<SubjectMatrix matrix={ss1Matrix()} save={save} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Mathematics for Tunde Okafor' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save subjects' }));

    const row = screen.getByText('Okafor, Tunde').closest('tr')!;
    expect(await within(row).findByText('Mathematics is not offered.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Mathematics for Tunde Okafor' })).toBeChecked();
  });

  it('shows one card per student on a phone', async () => {
    setWidth(false);
    render(<SubjectMatrix matrix={ss1Matrix()} save={vi.fn()} />);

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const card = screen.getByLabelText('Aisha Bello');
    await userEvent.click(within(card).getByLabelText('Fishery'));
    expect(within(card).getByText(/Choose only one/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save subjects' })).toBeDisabled();
  });
});
