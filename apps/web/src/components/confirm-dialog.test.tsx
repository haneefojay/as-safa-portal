import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { ConfirmDialog } from './confirm-dialog';

function setup(onConfirm: () => Promise<void>) {
  render(
    <ConfirmDialog
      open
      onOpenChange={vi.fn()}
      title="Publish JSS2 A First Term results?"
      confirmLabel="Publish and send"
      typeToConfirm="JSS2 A"
      onConfirm={onConfirm}
    />,
  );
}

describe('ConfirmDialog', () => {
  it('stays disabled until the text matches, then confirms with Enter', async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    setup(onConfirm);
    const button = screen.getByRole('button', { name: 'Publish and send' });
    expect(button).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/to confirm/), 'jss2 a{Enter}');
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('shows a failed action inside the dialog', async () => {
    setup(() =>
      Promise.reject(
        new ApiError({ status: 409, code: 'CONFLICT', message: 'Scores are incomplete.' }),
      ),
    );
    await userEvent.type(screen.getByLabelText(/to confirm/), 'JSS2 A');
    await userEvent.click(screen.getByRole('button', { name: 'Publish and send' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/./);
    expect(screen.getByRole('button', { name: 'Publish and send' })).toBeEnabled();
  });
});
