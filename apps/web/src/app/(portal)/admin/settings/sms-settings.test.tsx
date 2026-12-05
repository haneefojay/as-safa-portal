import { SETTING_DEFAULTS, type Settings } from '@asafa/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { fillTemplate, SmsSettings } from './sms-settings';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const settings: Settings = { ...SETTING_DEFAULTS };

const ready = () => screen.getByLabelText('When results are published');

describe('SmsSettings', () => {
  beforeEach(() => refresh.mockClear());
  afterEach(() => vi.restoreAllMocks());

  it('previews both templates with a long name and a link of the real length', () => {
    render(<SmsSettings settings={settings} onDirtyChange={vi.fn()} />);
    const sample = fillTemplate(SETTING_DEFAULTS['sms.resultsTemplate'], window.location.origin);
    expect(sample).toMatch(/^Oluwatobiloba's Second Term results are ready: http.*\/r\/x{22}$/);
    expect(screen.getByText(sample)).toBeInTheDocument();
    expect(screen.getAllByText('SMS units per text')).toHaveLength(2);
  });

  it('updates the length as the Admin types and warns over one unit', async () => {
    const onDirtyChange = vi.fn();
    render(<SmsSettings settings={settings} onDirtyChange={onDirtyChange} />);
    fireEvent.change(ready(), {
      target: {
        value: `As-Safa Academy: dear parent, ${'your ward '.repeat(10)}{firstName}'s {term} results are ready: {link}`,
      },
    });
    expect(await screen.findByText(/each text costs 2 units/)).toBeInTheDocument();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('warns when the link is missing and refuses an empty template', async () => {
    const user = userEvent.setup();
    const patch = vi.spyOn(apiClient, 'patch');
    render(<SmsSettings settings={settings} onDirtyChange={vi.fn()} />);
    fireEvent.change(ready(), { target: { value: 'Results are ready.' } });
    expect(screen.getByText(/There is no \{link\}/)).toBeInTheDocument();
    fireEvent.change(ready(), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Save texts' }));
    expect(patch).not.toHaveBeenCalled();
    expect(ready()).toHaveAttribute('aria-invalid', 'true');
  });

  it('saves both templates in one PATCH', async () => {
    const user = userEvent.setup();
    const patch = vi
      .spyOn(apiClient, 'patch')
      .mockImplementation((_path, body) =>
        Promise.resolve({ ...settings, ...(body as object) } as never),
      );
    render(<SmsSettings settings={settings} onDirtyChange={vi.fn()} />);
    fireEvent.change(ready(), { target: { value: 'As-Safa: {firstName} {term} results: {link}' } });
    await user.click(screen.getByRole('button', { name: 'Save texts' }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith('/settings', {
      'sms.resultsTemplate': 'As-Safa: {firstName} {term} results: {link}',
      'sms.resultsUpdatedTemplate': SETTING_DEFAULTS['sms.resultsUpdatedTemplate'],
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('switches the Admission Number check on the parent page', async () => {
    const user = userEvent.setup();
    const patch = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValue({ ...settings, 'parentLink.requireAdmissionNumber': true });
    render(<SmsSettings settings={settings} onDirtyChange={vi.fn()} />);
    const toggle = screen.getByRole('switch', { name: 'Ask for the Admission Number' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(patch).toHaveBeenCalledWith('/settings', { 'parentLink.requireAdmissionNumber': true });
    await waitFor(() => expect(toggle).toBeChecked());
  });
});
