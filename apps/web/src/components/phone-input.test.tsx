import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PhoneInput } from './phone-input';

function Harness({ onValueChange }: { onValueChange: (e164: string | null, raw: string) => void }) {
  const [value, setValue] = React.useState('');
  return (
    <>
      <label htmlFor="phone">Parent phone</label>
      <PhoneInput
        id="phone"
        value={value}
        onValueChange={(e164, raw) => {
          setValue(e164 ?? '');
          onValueChange(e164, raw);
        }}
      />
    </>
  );
}

describe('PhoneInput', () => {
  it.each([
    ['08031234567', '+2348031234567'],
    ['8031234567', '+2348031234567'],
    ['2348031234567', '+2348031234567'],
    ['+234 803 123 4567', '+2348031234567'],
  ])('returns E.164 for %s', async (typed, expected) => {
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    await userEvent.type(screen.getByLabelText('Parent phone'), typed);
    expect(onValueChange).toHaveBeenLastCalledWith(expected, typed);
  });

  it('formats the number for display on blur', async () => {
    render(<Harness onValueChange={vi.fn()} />);
    const input = screen.getByLabelText('Parent phone');
    await userEvent.type(input, '+2348031234567');
    await userEvent.tab();
    expect(input).toHaveValue('0803 123 4567');
  });

  it('returns null for a number that is not a Nigerian mobile', async () => {
    const onValueChange = vi.fn();
    render(<Harness onValueChange={onValueChange} />);
    await userEvent.type(screen.getByLabelText('Parent phone'), '12345');
    expect(onValueChange).toHaveBeenLastCalledWith(null, '12345');
  });

  it('shows a stored E.164 value in local format', () => {
    render(<PhoneInput aria-label="Phone" value="+2348031234567" onValueChange={vi.fn()} />);
    expect(screen.getByLabelText('Phone')).toHaveValue('0803 123 4567');
  });
});
