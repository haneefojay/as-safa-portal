import type { Publication } from '@asafa/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function renderPublish(republish = false) {
  const onPublished = vi.fn();
  const onOpenChange = vi.fn();
  render(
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
    />,
  );
  return { onPublished, onOpenChange };
}

const publishButton = () => screen.getByRole('button', { name: 'Publish results' });
const keyOf = (call: unknown[]) =>
  (call[2] as { headers: Record<string, string> }).headers['Idempotency-Key'];

describe('PublishClassDialog', () => {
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
    expect(screen.getByText(/34 texts, one to each student’s parent/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Text parents/ })).toBeChecked();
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

  it('does not text parents by default when republishing (ADR-0010)', () => {
    renderPublish(true);
    expect(
      screen.getByRole('heading', { name: 'Republish JSS2 A First Term results' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Text parents/ })).not.toBeChecked();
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
