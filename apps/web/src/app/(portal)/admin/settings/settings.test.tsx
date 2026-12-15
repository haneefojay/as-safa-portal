import {
  DEFAULT_GRADE_BANDS,
  type GradeBandList,
  SETTING_DEFAULTS,
  type Settings,
} from '@asafa/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { GradingSettings } from './grading-settings';
import { ReportCardSettings } from './report-card-settings';
import { SchoolSettings } from './school-settings';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock('@/components/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const settings: Settings = { ...SETTING_DEFAULTS, 'comments.bank': ['Well done.', 'Keep it up.'] };
const noSignature = { hasSignature: false, updatedAt: null };

describe('GradingSettings', () => {
  beforeEach(() => refresh.mockClear());
  afterEach(() => vi.restoreAllMocks());

  const list: GradeBandList = {
    items: [{ level: 'EARLY_YEARS', bands: [...DEFAULT_GRADE_BANDS] }],
  };

  it('shows a gap on the bar as the Admin edits, and will not save until it is closed', async () => {
    const user = userEvent.setup();
    const put = vi.spyOn(apiClient, 'put');
    render(<GradingSettings list={list} onDirtyChange={vi.fn()} guard={(action) => action()} />);
    expect(
      screen.getByRole('img', { name: 'The grades cover 0 to 100 with no gaps or overlaps.' }),
    ).toBeInTheDocument();
    const lowestA = screen.getByLabelText('Lowest total for A');
    await user.clear(lowestA);
    await user.type(lowestA, '85');
    expect(screen.getByRole('img', { name: 'Not covered: 80–84.' })).toBeInTheDocument();
    expect(screen.getByText('No grade covers 80–84.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save Early Years grades' }));
    expect(put).not.toHaveBeenCalled();
  });

  it('saves a valid scale highest first with PUT /grade-bands', async () => {
    const user = userEvent.setup();
    const put = vi
      .spyOn(apiClient, 'put')
      .mockImplementation((_path, body) => Promise.resolve(body as never));
    render(<GradingSettings list={list} onDirtyChange={vi.fn()} guard={(action) => action()} />);
    const remark = screen.getByLabelText('Remark for E');
    await user.clear(remark);
    await user.type(remark, 'Weak pass');
    await user.click(screen.getByRole('button', { name: 'Save Early Years grades' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const [path, body] = put.mock.calls[0]!;
    expect(path).toBe('/grade-bands');
    expect(body).toMatchObject({ level: 'EARLY_YEARS' });
    const bands = (body as { bands: { grade: string; remark: string }[] }).bands;
    expect(bands.map((b) => b.grade)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(bands[4]!.remark).toBe('Weak pass');
    expect(refresh).toHaveBeenCalled();
  });

  it('puts a level with no saved bands on the default scale', () => {
    render(
      <GradingSettings list={{ items: [] }} onDirtyChange={vi.fn()} guard={(action) => action()} />,
    );
    expect(screen.getAllByLabelText(/^Grade, band/)).toHaveLength(DEFAULT_GRADE_BANDS.length);
    expect(screen.getByRole('button', { name: 'Use the default scale' })).toBeDisabled();
  });
});

describe('ReportCardSettings', () => {
  afterEach(() => vi.restoreAllMocks());

  it('saves a switch straight away and puts it back if saving fails', async () => {
    const user = userEvent.setup();
    const patch = vi
      .spyOn(apiClient, 'patch')
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x' }))
      .mockResolvedValueOnce({ ...settings, 'reportCard.showPosition': false });
    render(
      <ReportCardSettings
        settings={settings}
        headSignature={noSignature}
        onDirtyChange={vi.fn()}
      />,
    );
    const position = screen.getByRole('switch', { name: 'Positions' });
    expect(position).toBeChecked();
    await user.click(position);
    await waitFor(() => expect(position).toBeChecked());
    expect(patch).toHaveBeenLastCalledWith('/settings', { 'reportCard.showPosition': false });
    await user.click(position);
    await waitFor(() => expect(position).not.toBeChecked());
  });

  it('has student photos off by default and turns them on (ADR-0023)', async () => {
    const user = userEvent.setup();
    const patch = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({ ...settings, 'reportCard.showPhoto': true });
    render(
      <ReportCardSettings
        settings={settings}
        headSignature={noSignature}
        onDirtyChange={vi.fn()}
      />,
    );
    const photos = screen.getByRole('switch', { name: 'Student photos' });
    expect(photos).not.toBeChecked();
    expect(photos).toHaveAccessibleDescription(/Students without a photo print as before/);
    await user.click(photos);
    await waitFor(() => expect(photos).toBeChecked());
    expect(patch).toHaveBeenCalledWith('/settings', { 'reportCard.showPhoto': true });
  });

  it('edits the suggested comments and saves the trimmed list', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({
      ...settings,
      'comments.bank': ['Keep it up.', 'A pleasure to teach.'],
    });
    render(
      <ReportCardSettings
        settings={settings}
        headSignature={noSignature}
        onDirtyChange={onDirtyChange}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save suggestions' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove suggested comment 1' }));
    await user.click(screen.getByRole('button', { name: 'Add a suggestion' }));
    const added = screen.getByLabelText('Suggested comment 2');
    expect(added).toHaveFocus();
    await user.type(added, '  A pleasure to teach. ');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Save suggestions' }));
    expect(patch).toHaveBeenCalledWith('/settings', {
      'comments.bank': ['Keep it up.', 'A pleasure to teach.'],
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it('will not save a repeated suggestion', async () => {
    const user = userEvent.setup();
    const patch = vi.spyOn(apiClient, 'patch');
    render(
      <ReportCardSettings
        settings={settings}
        headSignature={noSignature}
        onDirtyChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Add a suggestion' }));
    await user.type(screen.getByLabelText('Suggested comment 3'), 'well done.');
    await user.click(screen.getByRole('button', { name: 'Save suggestions' }));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('1 suggestion needs fixing.');
    expect(screen.getByText('This suggestion is already in the list.')).toBeInTheDocument();
  });
});

describe('SchoolSettings', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the setting keys, with an empty motto as null and the phone in E.164', async () => {
    const user = userEvent.setup();
    const patch = vi
      .spyOn(apiClient, 'patch')
      .mockImplementation((_p, body) =>
        Promise.resolve({ ...settings, ...(body as object) } as never),
      );
    render(<SchoolSettings settings={settings} logoUrl={null} onDirtyChange={vi.fn()} />);
    await user.clear(screen.getByLabelText('Motto (optional)'));
    await user.type(screen.getByLabelText('Phone number (optional)'), '0803 123 4567');
    await user.click(screen.getByRole('button', { name: 'Save school details' }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith('/settings', {
      'school.name': 'As-Safa Academy',
      'school.tagline': 'Montessori. English and Arabic speaking.',
      'school.motto': null,
      'school.address': 'Agbara-Igbesa, Ogun State',
      'school.phone': '+2348031234567',
    });
  });

  it('puts an API error on the field named by its setting key', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'patch').mockRejectedValue(
      new ApiError({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Invalid',
        details: [{ path: ['school.name'], message: 'Name is too long.' }],
      }),
    );
    render(<SchoolSettings settings={settings} logoUrl={null} onDirtyChange={vi.fn()} />);
    await user.type(screen.getByLabelText('Motto (optional)'), 'Knowledge is light');
    await user.click(screen.getByRole('button', { name: 'Save school details' }));
    expect(await screen.findByText('Name is too long.')).toBeInTheDocument();
    expect(screen.getByLabelText('School name')).toHaveFocus();
  });

  it('checks the logo type before uploading', () => {
    render(<SchoolSettings settings={settings} logoUrl={null} onDirtyChange={vi.fn()} />);
    const card = screen.getByRole('heading', { name: 'Logo' }).closest('section')!;
    const input = card.querySelector('input[type="file"]')!;
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'logo.gif', { type: 'image/gif' })] },
    });
    expect(within(card).getByRole('alert')).toHaveTextContent('Choose a PNG or JPEG image.');
  });
});
