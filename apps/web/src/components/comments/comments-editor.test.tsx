import type { MeResponse, SaveCommentsResponse } from '@asafa/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/providers/auth-provider';
import { ApiError } from '@/lib/api-client';
import type { CommentSaveRow } from './comment-state';
import { type CommentsApi, CommentsEditor } from './comments-editor';
import { cids, jss2Comments } from './fixtures';

vi.mock('@/components/ui/sonner', () => ({ toast: { info: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const me = { user: { id: 'teacher-7', role: 'TEACHER' } } as unknown as MeResponse;
const bank = ['A hardworking student.', 'Should pay more attention in class.'];

function setup(data = jss2Comments(), api?: CommentsApi) {
  const io: CommentsApi = api ?? {
    save: vi.fn((rows: CommentSaveRow[]) =>
      Promise.resolve<SaveCommentsResponse>({
        changed: rows.length,
        rows: data.rows.map((r) => {
          const sent = rows.find((s) => s.enrollmentId === r.enrollmentId);
          return sent
            ? {
                ...r,
                classTeacherComment: sent.classTeacherComment ?? null,
                classTeacherCommentAt: '2026-12-04T10:00:00.000Z',
              }
            : r;
        }),
      }),
    ),
    reload: vi.fn(() => Promise.resolve(data)),
  };
  render(
    <AuthProvider me={me}>
      <CommentsEditor data={data} kind="classTeacher" bank={bank} api={io} />
    </AuthProvider>,
  );
  return io;
}

describe('CommentsEditor', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('shows the average and subject completeness beside each box', () => {
    setup();
    expect(screen.getByText('Average 64.25')).toBeInTheDocument();
    expect(screen.getByText('12 of 14 subjects complete')).toBeInTheDocument();
    expect(screen.getByText('Average not yet')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 have a comment')).toBeInTheDocument();
  });

  it('counts characters and flags a comment over 500', () => {
    setup();
    const box = screen.getByRole('textbox', { name: 'Comment for Bello, Aisha' });
    fireEvent.change(box, { target: { value: 'Neat work.' } });
    expect(screen.getByText('10 of 500 characters')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'x'.repeat(505) } });
    expect(screen.getByText('5 characters too long (505 of 500)')).toBeInTheDocument();
    expect(box).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows suggested comments for the focused student and inserts at the cursor', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByRole('button', { name: bank[0] })).not.toBeInTheDocument();
    const box = screen.getByRole('textbox', { name: 'Comment for Bello, Aisha' });
    await user.click(box);
    await user.type(box, 'Polite.');
    await user.click(screen.getByRole('button', { name: bank[1] }));
    expect(box).toHaveValue('Polite. Should pay more attention in class.');
  });

  it('autosaves after a pause and shows Saved', async () => {
    vi.useFakeTimers();
    const io = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Comment for Bello, Aisha' }), {
      target: { value: 'Good term.' },
    });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(io.save).toHaveBeenCalledWith([
      { enrollmentId: cids.aisha, classTeacherComment: 'Good term.', updatedAt: null },
    ]);
    expect(screen.getByText(/^Saved/)).toBeInTheDocument();
  });

  it('reloads a comment changed elsewhere and marks it', async () => {
    vi.useFakeTimers();
    const data = jss2Comments();
    const fresh = jss2Comments({
      rows: data.rows.map((r) =>
        r.enrollmentId === cids.tunde
          ? {
              ...r,
              classTeacherComment: 'Changed by the Admin.',
              classTeacherCommentAt: '2026-12-04T11:00:00.000Z',
            }
          : r,
      ),
    });
    const save = vi.fn().mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'STALE_ROW',
        message: 'x',
        details: [{ path: ['rows', 0], message: 'x' }],
      }),
    );
    setup(data, { save, reload: vi.fn(() => Promise.resolve(fresh)) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Comment for Okafor, Tunde' }), {
      target: { value: 'Mine.' },
    });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(screen.getByRole('textbox', { name: 'Comment for Okafor, Tunde' })).toHaveValue(
      'Changed by the Admin.',
    );
    expect(screen.getByText('Updated elsewhere, check this comment')).toBeInTheDocument();
  });

  it('is read only with a banner once published', () => {
    setup(jss2Comments({ locked: true, lockedReason: 'PUBLISHED', canEdit: false }));
    expect(
      screen.getByText('These results are published, so comments are read only.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Comment for Bello, Aisha' })).toHaveAttribute(
      'readonly',
    );
  });
});
