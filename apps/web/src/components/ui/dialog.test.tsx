import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';

/** A dialog opened from a plain button through `open`, as most dialogs in the portal are. */
function Opener() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Unpublish results
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Unpublish JSS2 First Term results?</DialogTitle>
          <DialogDescription>Parents’ links stop working.</DialogDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Keep published
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe('DialogContent', () => {
  it.each([
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    [
      'a button in the dialog',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Keep published' })),
    ],
  ])('returns focus to the button that opened it when closed by %s', async (_how, close) => {
    const user = userEvent.setup();
    render(<Opener />);
    const opener = screen.getByRole('button', { name: 'Unpublish results' });
    opener.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(opener).not.toHaveFocus();

    await close(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});
