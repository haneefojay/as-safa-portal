import type { MeResponse, SaveScoreSheetResponse, ScoreSheet } from '@asafa/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/providers/auth-provider';
import { ApiError } from '@/lib/api-client';
import { basicScienceSheet, ids, savedRow } from './fixtures';
import { ScoreEntry } from './score-entry';

vi.mock('@/components/ui/sonner', () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const me = { user: { id: 'teacher-1', role: 'TEACHER' } } as unknown as MeResponse;

function setWidth(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

type SaveBody = { rows: { enrollmentId: string }[] };

/** Echoes the saved rows back as the API would (recomputed by the server). */
function echoSave(sheet: ScoreSheet) {
  return vi.fn((body: unknown): Promise<SaveScoreSheetResponse> => {
    const { rows } = body as SaveBody;
    return Promise.resolve({
      changed: rows.length,
      rows: rows.map((r) =>
        savedRow(
          sheet.rows.find((s) => s.enrollmentId === r.enrollmentId)!,
          r,
        ),
      ),
    });
  });
}

function renderEntry(sheet = basicScienceSheet(), api?: Parameters<typeof ScoreEntry>[0]['api']) {
  const io = api ?? { save: echoSave(sheet), reload: vi.fn(() => Promise.resolve(sheet)) };
  render(
    <AuthProvider me={me}>
      <ScoreEntry sheet={sheet} api={io} />
    </AuthProvider>,
  );
  return io;
}

const cell = (label: string) => screen.getByRole('textbox', { name: label });

/** Types a whole value into a cell (fake-timer tests; userEvent waits on real timers). */
const enter = (label: string, value: string) =>
  fireEvent.change(cell(label), { target: { value } });

describe('ScoreEntry (grid)', () => {
  beforeEach(() => {
    setWidth(true);
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('moves with Enter across a row, then to the next row, and with arrow keys', async () => {
    const user = userEvent.setup();
    renderEntry();
    await user.click(cell('Test 1 for Aisha Bello'));
    await user.keyboard('12{Enter}');
    expect(cell('Test 2 for Aisha Bello')).toHaveFocus();
    await user.keyboard('a{Enter}');
    expect(cell('Test 2 for Aisha Bello')).toHaveValue('ABS');
    expect(cell('Exam for Aisha Bello')).toHaveFocus();
    await user.keyboard('40{Enter}');
    expect(cell('Test 1 for Tunde Okafor')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(cell('Test 1 for Ngozi Eze')).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(cell('Test 1 for Aisha Bello')).toHaveFocus();

    const row = cell('Test 1 for Aisha Bello').closest('tr')!;
    expect(within(row).getByText('52')).toBeInTheDocument();
    expect(within(row).getByText('D')).toBeInTheDocument();
    expect(within(row).getByText('Complete')).toBeInTheDocument();
  });

  it('highlights an out-of-range value with the limit and does not send it', async () => {
    vi.useFakeTimers();
    const io = renderEntry();
    enter('Test 1 for Aisha Bello', '21');
    expect(cell('Test 1 for Aisha Bello')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('max 20')).toBeInTheDocument();
    expect(screen.getByText('1 row needs fixing')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(vi.mocked(io.save)).not.toHaveBeenCalled();
  });

  it('batches edits in several rows into one save after 1.5 s idle', async () => {
    vi.useFakeTimers();
    const io = renderEntry();
    // Typing in one row: focus stays in the row, so only the idle timer saves.
    enter('Test 1 for Aisha Bello', '10');
    enter('Test 2 for Aisha Bello', '11');
    expect(vi.mocked(io.save)).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(vi.mocked(io.save)).toHaveBeenCalledTimes(1);
    expect((vi.mocked(io.save).mock.calls[0]![0] as SaveBody).rows).toEqual([
      expect.objectContaining({ enrollmentId: ids.aisha, test1: 10, test2: 11, exam: null }),
    ]);
    expect(screen.getByText(/^Saved \d\d:\d\d$/)).toBeInTheDocument();
  });

  it('keeps edits through a network failure and retries until saved', async () => {
    vi.useFakeTimers();
    const sheet = basicScienceSheet();
    const save = echoSave(sheet);
    save.mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x' }));
    renderEntry(sheet, { save, reload: vi.fn() });
    enter('Exam for Tunde Okafor', '45');
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(screen.getByText(/Not saved\. Trying again shortly/)).toBeInTheDocument();
    expect(cell('Exam for Tunde Okafor')).toHaveValue('45');
    expect(
      JSON.parse(
        window.localStorage.getItem(
          `asafa:draft:scores:teacher-1:${ids.class}:${ids.subject}:${ids.term}`,
        )!,
      ),
    ).toMatchObject({
      [ids.tunde]: { base: '2026-12-04T09:00:00.000Z', value: { exam: '45' } },
    });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/^Saved/)).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
  });

  it('reloads and highlights stale rows, then resends the others', async () => {
    vi.useFakeTimers();
    const sheet = basicScienceSheet();
    const save = echoSave(sheet);
    save.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'STALE_ROW',
        message: 'Changed elsewhere',
        details: [{ path: ['rows', 1], message: 'Changed elsewhere. Reload this row.' }],
      }),
    );
    const fresh = basicScienceSheet({
      rows: sheet.rows.map((r) =>
        r.enrollmentId === ids.tunde ? savedRow(r, { test2: 16, total: 31 }) : r,
      ),
    });
    const reload = vi.fn(() => Promise.resolve(fresh));
    renderEntry(sheet, { save, reload });

    enter('Test 1 for Aisha Bello', '8');
    enter('Test 2 for Tunde Okafor', '3');
    await act(() => vi.advanceTimersByTimeAsync(1500));

    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Updated elsewhere, check this row')).toBeInTheDocument();
    expect(cell('Test 2 for Tunde Okafor')).toHaveValue('16');
    expect(save).toHaveBeenCalledTimes(2);
    expect((save.mock.calls[1]![0] as SaveBody).rows.map((r) => r.enrollmentId)).toEqual([
      ids.aisha,
    ]);
  });

  it('switches to read only with the banner when the results are locked (423)', async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockRejectedValue(
      new ApiError({
        status: 423,
        code: 'RESULTS_LOCKED',
        message: 'Published',
        details: [{ path: ['lockedReason'], message: 'PUBLISHED' }],
      }),
    );
    renderEntry(basicScienceSheet(), { save, reload: vi.fn() });
    enter('Test 1 for Aisha Bello', '5');
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(
      screen.getByText('These results are published, so scores are read only.'),
    ).toBeInTheDocument();
    expect(cell('Test 1 for Aisha Bello')).toHaveAttribute('readonly');
    expect(screen.getByText('Read only')).toBeInTheDocument();
  });

  it('shows a closed term as read only from the start', () => {
    renderEntry(
      basicScienceSheet({ locked: true, lockedReason: 'TERM_NOT_ACTIVE', canEdit: false }),
    );
    expect(screen.getByText('First Term is closed, so scores are read only.')).toBeInTheDocument();
    expect(cell('Exam for Ngozi Eze')).toHaveAttribute('readonly');
  });

  it('restores unsaved rows kept on this device and saves them', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem(
      `asafa:draft:scores:teacher-1:${ids.class}:${ids.subject}:${ids.term}`,
      JSON.stringify({
        [ids.aisha]: { base: null, value: { test1: '9', test2: '', exam: '' } },
        // Saved elsewhere since: dropped.
        [ids.tunde]: { base: 'old', value: { test1: '1', test2: '', exam: '' } },
      }),
    );
    const io = renderEntry();
    expect(cell('Test 1 for Aisha Bello')).toHaveValue('9');
    expect(cell('Test 1 for Tunde Okafor')).toHaveValue('15');
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(
      (vi.mocked(io.save).mock.calls[0]![0] as SaveBody).rows.map((r) => r.enrollmentId),
    ).toEqual([ids.aisha]);
  });

  it('filters to incomplete students and keeps a row while it is being completed', async () => {
    const user = userEvent.setup();
    renderEntry();
    await user.click(screen.getByRole('switch'));
    expect(screen.queryByRole('textbox', { name: 'Test 1 for Ngozi Eze' })).not.toBeInTheDocument();
    enter('Test 1 for Aisha Bello', '10');
    enter('Test 2 for Aisha Bello', '10');
    enter('Exam for Aisha Bello', '10');
    expect(cell('Exam for Aisha Bello')).toBeInTheDocument();
  });
});

describe('ScoreEntry (phone)', () => {
  beforeEach(() => {
    setWidth(false);
    window.localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows one student per card with ABS switches and Previous/Next', async () => {
    const user = userEvent.setup();
    renderEntry();
    expect(screen.getByRole('heading', { name: 'Aisha Bello' })).toBeInTheDocument();
    const test1 = screen.getByLabelText('Test 1 (out of 20)');
    expect(test1).toHaveAttribute('inputmode', 'numeric');
    expect(test1).toHaveAttribute('enterkeyhint', 'next');
    await user.click(screen.getByRole('button', { name: 'Test 2 ABS (absent)' }));
    expect(screen.getByRole('button', { name: 'Test 2 ABS (absent)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Test 2 (out of 20)')).toHaveValue('ABS');
    await user.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByRole('heading', { name: 'Tunde Okafor' })).toBeInTheDocument();
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
  });

  it('moves to the next student when Enter is pressed on the exam', async () => {
    const user = userEvent.setup();
    renderEntry();
    await user.type(screen.getByLabelText('Exam (out of 60)'), '30{Enter}');
    expect(screen.getByRole('heading', { name: 'Tunde Okafor' })).toBeInTheDocument();
    expect(screen.getByLabelText('Test 1 (out of 20)')).toHaveFocus();
  });
});
