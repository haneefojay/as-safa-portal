import type { MeResponse, SaveConductResponse } from '@asafa/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/providers/auth-provider';
import { type ConductApi, ConductEditor } from './conduct-editor';
import type { ConductSaveRow } from './conduct-state';
import { ids, jss2Conduct } from './fixtures';

vi.mock('@/components/ui/sonner', () => ({ toast: { info: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const me = { user: { id: 'teacher-7', role: 'TEACHER' } } as unknown as MeResponse;

function setup(data = jss2Conduct()) {
  const io: ConductApi = {
    save: vi.fn((rows: ConductSaveRow[]) =>
      Promise.resolve<SaveConductResponse>({
        changed: rows.length,
        rows: data.rows.map((r) => {
          const sent = rows.find((s) => s.enrollmentId === r.enrollmentId);
          return sent ? { ...r, ...sent, conductAt: '2026-12-05T10:00:00.000Z' } : r;
        }),
      }),
    ),
    reload: vi.fn(() => Promise.resolve(data)),
  };
  render(
    <AuthProvider me={me}>
      <ConductEditor data={data} api={io} />
    </AuthProvider>,
  );
  return io;
}

const box = (name: RegExp) => screen.getByRole('textbox', { name });

describe('ConductEditor', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('labels every box with the field and the student, and counts complete rows', () => {
    setup();
    expect(box(/^Present \(of 62 days\) for Bello, Aisha$/)).toHaveValue('');
    expect(box(/^Punctuality for Okafor, Tunde$/)).toHaveValue('8');
    expect(screen.getByText('1 of 2 complete')).toBeInTheDocument();
  });

  it('autosaves after a pause, keeping digits only', async () => {
    vi.useFakeTimers();
    const io = setup();
    fireEvent.change(box(/^Present .* for Bello, Aisha$/), { target: { value: '5a8' } });
    expect(box(/^Present .* for Bello, Aisha$/)).toHaveValue('58');
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(io.save).toHaveBeenCalledWith([
      expect.objectContaining({ enrollmentId: ids.aisha, daysPresent: 58, updatedAt: null }),
    ]);
    expect(screen.getByText(/^Saved/)).toBeInTheDocument();
  });

  it('flags a value out of range and does not save it', async () => {
    vi.useFakeTimers();
    const io = setup();
    const honesty = box(/^Honesty for Okafor, Tunde$/);
    fireEvent.change(honesty, { target: { value: '11' } });
    expect(honesty).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Honesty must be from 1 to 10.')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(io.save).not.toHaveBeenCalled();
  });

  it('says when the days school opened are not set, and is read only when locked', () => {
    setup(
      jss2Conduct({ daysOpened: null, locked: true, canEdit: false, lockedReason: 'PUBLISHED' }),
    );
    expect(
      screen.getByText('These results are published, so these are read only.'),
    ).toBeInTheDocument();
    expect(box(/^Honesty for Okafor, Tunde$/)).toHaveAttribute('readonly');
  });
});
