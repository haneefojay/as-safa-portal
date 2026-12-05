import type { Publication, PublishSmsPreview } from '@asafa/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { PublishClassDialog, PublishReadyDialog, UnpublishDialog } from './publish-dialogs';

const classId = '11111111-1111-4111-8111-111111111111';
const termId = '33333333-3333-4333-8333-333333333333';

const publication = {
  classId,
  className: 'JSS2 A',
  status: 'PUBLISHED',
  version: 1,
} as Publication;

const firstPreview: PublishSmsPreview = {
  recipients: 34,
  updated: 0,
  firstTime: 34,
  changedStudents: [],
  skipped: [],
  encoding: 'GSM7',
  segments: 1,
  estimatedUnits: 34,
  sampleMessage:
    "Oluwatobiloba's First Term results are ready: https://asafa.example/r/xxxxxxxxxxxxxxxxxxxxxx",
  warnings: [],
};

const e = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** ADR-0020 republish: 1 corrected score moved 2 positions; 1 student added since v1. */
const republishPreview: PublishSmsPreview = {
  ...firstPreview,
  recipients: 4,
  updated: 3,
  firstTime: 1,
  estimatedUnits: 4,
  changedStudents: [
    { enrollmentId: e(1), name: 'Bello Aisha', reason: 'RESULTS' },
    { enrollmentId: e(2), name: 'Okafor Tunde', reason: 'POSITION' },
    { enrollmentId: e(3), name: 'Musa Halima', reason: 'POSITION' },
  ],
  sampleMessage:
    "Oluwatobiloba's First Term results have been updated: https://asafa.example/r/xxxxxxxxxxxxxxxxxxxxxx",
};

function mockPreview(preview: PublishSmsPreview | Error = firstPreview) {
  return vi
    .spyOn(apiClient, 'get')
    .mockImplementation(() =>
      preview instanceof Error ? Promise.reject(preview) : Promise.resolve(preview),
    );
}

function renderPublish(republish = false) {
  const onPublished = vi.fn();
  const onOpenChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PublishClassDialog
        open
        onOpenChange={onOpenChange}
        classId={classId}
        className="JSS2 A"
        termId={termId}
        termName="First Term"
        students={34}
        republish={republish}
        onPublished={onPublished}
      />
    </QueryClientProvider>,
  );
  return { onPublished, onOpenChange };
}

const textParents = () => screen.getByRole('checkbox', { name: /Text parents/ });

const publishButton = () => screen.getByRole('button', { name: 'Publish results' });
const keyOf = (call: unknown[]) =>
  (call[2] as { headers: Record<string, string> }).headers['Idempotency-Key'];

describe('PublishClassDialog', () => {
  beforeEach(() => {
    mockPreview();
  });
  afterEach(() => vi.restoreAllMocks());

  it('states the consequence and needs the class name typed before publishing', async () => {
    const user = userEvent.setup();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(publication);
    const { onPublished } = renderPublish();
    expect(
      screen.getByRole('heading', { name: 'Publish JSS2 A First Term results' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/34 students\. Students can see their report cards/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('34 texts, about 34 SMS units, one to each student’s parent.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Oluwatobiloba's First Term results are ready/)).toBeInTheDocument();
    expect(textParents()).toBeChecked();
    expect(apiClient.get).toHaveBeenCalledWith(
      `/classes/${classId}/terms/${termId}/publication/sms-preview`,
      expect.anything(),
    );
    expect(publishButton()).toBeDisabled();
    await user.type(screen.getByLabelText(/to confirm/), 'jss2 a');
    expect(publishButton()).toBeEnabled();
    await user.click(publishButton());
    expect(post).toHaveBeenCalledWith(
      `/classes/${classId}/terms/${termId}/publish`,
      { force: false, notifyParents: true },
      { headers: { 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) } },
    );
    expect(onPublished).toHaveBeenCalledWith(publication);
  });

  it('republishing texts only changed students, ticked by default (ADR-0020)', async () => {
    mockPreview(republishPreview);
    renderPublish(true);
    expect(
      screen.getByRole('heading', { name: 'Republish JSS2 A First Term results' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        '4 texts, about 4 SMS units: 1 student’s scores or comments changed; 2 students’ positions changed because of that; 1 student has not had a results text yet.',
      ),
    ).toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(within(list).getByText('Bello Aisha')).toBeInTheDocument();
    expect(within(list).getAllByText('Position')).toHaveLength(2);
    expect(textParents()).toBeChecked();
    expect(textParents()).toBeEnabled();
  });

  it('republishing with nobody to text disables the box', async () => {
    mockPreview({
      ...republishPreview,
      recipients: 0,
      updated: 0,
      firstTime: 0,
      estimatedUnits: 0,
      changedStudents: [],
    });
    const user = userEvent.setup();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(publication);
    renderPublish(true);
    expect(
      await screen.findByText('No student’s results changed, so no texts will be sent.'),
    ).toBeInTheDocument();
    expect(textParents()).not.toBeChecked();
    expect(textParents()).toBeDisabled();
    await user.type(screen.getByLabelText(/to confirm/), 'JSS2 A');
    await user.click(publishButton());
    expect(post.mock.calls[0]![1]).toEqual({ force: false, notifyParents: false });
  });

  it('lets the Admin untick the texts, and warns about long texts and skipped students', async () => {
    mockPreview({
      ...firstPreview,
      segments: 2,
      estimatedUnits: 68,
      warnings: ['The message is longer than one SMS unit, so each text costs 2 units.'],
      skipped: [{ enrollmentId: e(9), name: 'Eze Chidi' }],
    });
    const user = userEvent.setup();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(publication);
    renderPublish();
    expect(
      await screen.findByText(
        'The message is longer than one SMS unit, so each text costs 2 units.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/No text for Eze Chidi/)).toBeInTheDocument();
    await user.click(textParents());
    await user.type(screen.getByLabelText(/to confirm/), 'JSS2 A');
    await user.click(publishButton());
    expect(post.mock.calls[0]![1]).toEqual({ force: false, notifyParents: false });
  });

  it('offers a retry when the preview cannot load; a republish then texts nobody', async () => {
    const get = mockPreview(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x' }));
    const user = userEvent.setup();
    renderPublish(true);
    expect(await screen.findByText(/Could not work out the texts/)).toBeInTheDocument();
    expect(textParents()).not.toBeChecked();
    get.mockResolvedValue(republishPreview);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/4 texts, about 4 SMS units/)).toBeInTheDocument();
  });

  it('reuses the same idempotency key when retrying after a dropped connection', async () => {
    const user = userEvent.setup();
    const post = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x' }))
      .mockResolvedValue(publication);
    renderPublish();
    await user.type(screen.getByLabelText(/to confirm/), 'JSS2 A');
    await user.click(publishButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach the server/);
    await user.click(publishButton());
    expect(post).toHaveBeenCalledTimes(2);
    expect(keyOf(post.mock.calls[0]!)).toBe(keyOf(post.mock.calls[1]!));
  });

  it('lists missing items and publishes anyway only with a reason', async () => {
    const user = userEvent.setup();
    const post = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          code: 'RESULTS_INCOMPLETE',
          message: '2 students have missing items.',
          details: [
            { path: ['students', 'e1'], message: 'Bello Aisha: Mathematics not complete.' },
            { path: ['students', 'e2'], message: 'Okafor Tunde: no class teacher comment.' },
          ],
        }),
      )
      .mockResolvedValue(publication);
    renderPublish();
    await user.type(screen.getByLabelText(/to confirm/), 'JSS2 A');
    await user.click(publishButton());

    expect(
      await screen.findByRole('heading', { name: '2 students in JSS2 A have missing items' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bello Aisha: Mathematics not complete.')).toBeInTheDocument();
    const anyway = screen.getByRole('button', { name: 'Publish anyway' });
    expect(anyway).toBeDisabled();
    await user.type(screen.getByLabelText('Why publish with missing items?'), 'Ill');
    expect(screen.getByText('At least 10 characters.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Why publish with missing items?'), ' for the exam week');
    await user.click(anyway);
    expect(post.mock.calls[1]![1]).toEqual({
      force: true,
      forceReason: 'Ill for the exam week',
      notifyParents: true,
    });
    expect(keyOf(post.mock.calls[1]!)).not.toBe(keyOf(post.mock.calls[0]!));
  });
});

describe('UnpublishDialog', () => {
  afterEach(() => vi.restoreAllMocks());

  it('needs a reason of at least 10 characters', async () => {
    const user = userEvent.setup();
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ ...publication, status: 'UNPUBLISHED' });
    render(
      <UnpublishDialog
        open
        onOpenChange={vi.fn()}
        classId={classId}
        className="JSS2 A"
        termId={termId}
        termName="First Term"
        onUnpublished={vi.fn()}
      />,
    );
    expect(screen.getByText(/parent links stop working/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Unpublish results' });
    await user.type(screen.getByLabelText('Reason'), 'Typo');
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText('Reason'), ' in a Maths score');
    await user.click(button);
    expect(post).toHaveBeenCalledWith(`/classes/${classId}/terms/${termId}/unpublish`, {
      reason: 'Typo in a Maths score',
    });
  });
});

describe('PublishReadyDialog', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the ready classes and needs a tick', async () => {
    const user = userEvent.setup();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ items: [] });
    render(
      <PublishReadyDialog
        open
        onOpenChange={vi.fn()}
        termId={termId}
        termName="First Term"
        classes={[
          { classId: 'a', className: 'JSS2 A', students: 9 },
          { classId: 'b', className: 'Primary 4', students: 8 },
        ]}
        onDone={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Publish First Term results for 2 ready classes?' }),
    ).toBeInTheDocument();
    expect(screen.getByText('17 students in total.', { exact: false })).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Publish 2 classes' });
    expect(button).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /I have checked/ }));
    await user.click(button);
    expect(post).toHaveBeenCalledWith(
      `/terms/${termId}/publish-ready`,
      { notifyParents: true },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );
  });
});
