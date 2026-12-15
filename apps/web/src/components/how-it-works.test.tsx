import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HowItWorks } from './how-it-works';

describe('HowItWorks', () => {
  it('is closed until its summary is pressed', async () => {
    render(
      <HowItWorks>
        <p>Scores save as you type.</p>
      </HowItWorks>,
    );
    const details = screen.getByText('How this works').closest('details');
    expect(details).not.toHaveAttribute('open');
    await userEvent.click(screen.getByText('How this works'));
    expect(details).toHaveAttribute('open');
    expect(screen.getByText('Scores save as you type.')).toBeVisible();
  });
});
