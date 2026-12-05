import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { classOptions, ids, jss1a, ss3a } from '../fixtures';
import { PromotionClass } from './promotion-class';

vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function setWidth(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

// Radix Select uses pointer capture and scrollIntoView, which jsdom lacks.
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

async function choose(trigger: string, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: trigger }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

describe('PromotionClass', () => {
  beforeEach(() => setWidth(true));
  afterEach(() => vi.unstubAllGlobals());

  it('labels the average as reference only and shows no colour or rule', () => {
    render(
      <PromotionClass data={jss1a()} classes={classOptions} save={vi.fn()} markAll={vi.fn()} />,
    );
    expect(
      screen.getByText(
        'The third term average is shown for reference only. The school decides each outcome.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Third term average/ })).toHaveTextContent(
      'reference only',
    );
    const row = screen.getByText('Okafor, Tunde').closest('tr')!;
    expect(within(row).getByText('64.50')).not.toHaveClass('text-danger-600');
  });

  it('records Repeating and saves only that row', async () => {
    const data = jss1a();
    const save = vi.fn().mockResolvedValue(data);
    render(<PromotionClass data={data} classes={classOptions} save={save} markAll={vi.fn()} />);

    await choose('Outcome for Aisha Bello', 'Repeating');
    expect(screen.getByRole('combobox', { name: 'Next class for Aisha Bello' })).toHaveTextContent(
      'JSS1 A',
    );
    expect(screen.getByText('1 student changed, not saved')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(save).toHaveBeenCalledWith({
      decisions: [{ enrollmentId: ids.aisha, outcome: 'REPEATED', nextClassId: ids.jss1a }],
    });
  });

  it('turns mark-all off while there are unsaved edits', async () => {
    render(
      <PromotionClass data={jss1a()} classes={classOptions} save={vi.fn()} markAll={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Mark all' })).toBeEnabled();
    await choose('Outcome for Aisha Bello', 'Promoted');
    expect(screen.getByRole('button', { name: 'Mark all' })).toBeDisabled();
    expect(screen.getByText('Save or discard your changes first.')).toBeInTheDocument();
  });

  it('asks first when mark-all would replace recorded decisions', async () => {
    const data = jss1a();
    const markAll = vi.fn().mockResolvedValue(data);
    render(<PromotionClass data={data} classes={classOptions} save={vi.fn()} markAll={markAll} />);

    await userEvent.click(screen.getByRole('button', { name: 'Mark all' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('This replaces 1 decision already recorded.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark all as promoted' }));
    expect(markAll).toHaveBeenCalledWith(ids.jss2a);
  });

  it('shows applied decisions read-only', () => {
    render(
      <PromotionClass data={jss1a()} classes={classOptions} save={vi.fn()} markAll={vi.fn()} />,
    );
    const row = screen.getByText('Eze, Chiamaka').closest('tr')!;
    expect(within(row).getByText('Applied')).toBeInTheDocument();
    expect(within(row).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('offers "Mark all as graduated" for the last class, saved with the normal Save', async () => {
    const data = ss3a();
    const save = vi.fn().mockResolvedValue(data);
    render(<PromotionClass data={data} classes={classOptions} save={save} markAll={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Mark all' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as graduated' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save decisions' }));
    expect(save.mock.calls[0]![0].decisions).toHaveLength(2);
    expect(save.mock.calls[0]![0].decisions[0]).toMatchObject({ outcome: 'GRADUATED' });
  });

  it('blocks saving Promoted with no next class', async () => {
    render(
      <PromotionClass data={ss3a()} classes={classOptions} save={vi.fn()} markAll={vi.fn()} />,
    );
    await choose('Outcome for Aisha Bello', 'Promoted');
    expect(screen.getByText('Choose the class the student moves to.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save decisions' })).toBeDisabled();
  });

  it('shows one card per student on a phone', () => {
    setWidth(false);
    render(
      <PromotionClass data={jss1a()} classes={classOptions} save={vi.fn()} markAll={vi.fn()} />,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('combobox', { name: 'Outcome for Aisha Bello' })).toBeInTheDocument();
  });
});
