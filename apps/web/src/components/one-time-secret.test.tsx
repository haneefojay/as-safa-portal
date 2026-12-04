import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OneTimeSecret } from './one-time-secret';

function Harness({ onAcknowledge }: { onAcknowledge: () => void }) {
  const [open, setOpen] = React.useState(true);
  return (
    <OneTimeSecret
      open={open}
      title="Password for Aisha Bello"
      description="Login ID: ASA/2026/0142"
      secret="k7Pm4Q"
      onAcknowledge={() => {
        onAcknowledge();
        setOpen(false);
      }}
    />
  );
}

describe('OneTimeSecret', () => {
  it('shows the secret and cannot be closed with Escape or a close button', async () => {
    render(<Harness onAcknowledge={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('k7Pm4Q')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('cannot be closed by clicking outside', async () => {
    // A modal sets pointer-events: none on the page behind it; click it anyway.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<Harness onAcknowledge={vi.fn()} />);
    await user.click(document.body);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('copies the secret to the clipboard', async () => {
    const user = userEvent.setup();
    render(<Harness onAcknowledge={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await expect(navigator.clipboard.readText()).resolves.toBe('k7Pm4Q');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('closes only after "I have noted it"', async () => {
    const onAcknowledge = vi.fn();
    render(<Harness onAcknowledge={onAcknowledge} />);
    await userEvent.click(screen.getByRole('button', { name: 'I have noted it' }));
    expect(onAcknowledge).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
