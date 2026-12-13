import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { SignaturePad, signatureFileProblem } from './signature-pad';

vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn() } }));

const props = {
  title: 'Your signature',
  description: 'Printed under your remark.',
  savePath: '/me/signature',
  imagePath: '/me/signature/image',
};

describe('SignaturePad', () => {
  afterEach(() => vi.restoreAllMocks());

  it('checks the file type and size before uploading', () => {
    expect(signatureFileProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(signatureFileProblem({ type: 'image/gif', size: 1000 })).toBe(
      'Choose a photo: PNG, JPEG or WebP.',
    );
    expect(signatureFileProblem({ type: 'image/jpeg', size: 4 * 1024 * 1024 })).toBe(
      'Choose a photo under 3 MB.',
    );
  });

  it('opens on the drawing area when there is no signature, with Save disabled until drawn', () => {
    render(<SignaturePad {...props} updatedAt={null} />);
    expect(screen.getByLabelText(/Signature area/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save signature' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('shows the signature on file, and lets the teacher draw a new one or cancel', async () => {
    const user = userEvent.setup();
    render(<SignaturePad {...props} updatedAt="2026-12-13T10:00:00.000Z" />);
    expect(screen.getByRole('img', { name: 'Your signature on file' })).toHaveAttribute(
      'src',
      '/api/v1/me/signature/image?v=2026-12-13T10%3A00%3A00.000Z',
    );
    await user.click(screen.getByRole('button', { name: 'Draw a new signature' }));
    expect(screen.getByLabelText(/Signature area/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('img', { name: 'Your signature on file' })).toBeInTheDocument();
  });

  it('uploads a chosen photo as the signature field', async () => {
    const user = userEvent.setup();
    const put = vi
      .spyOn(apiClient, 'put')
      .mockResolvedValue({ hasSignature: true, updatedAt: '2026-12-13T11:00:00.000Z' });
    const onSaved = vi.fn();
    const { container } = render(<SignaturePad {...props} updatedAt={null} onSaved={onSaved} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'sign.jpg', { type: 'image/jpeg' }));
    expect(put).toHaveBeenCalledWith('/me/signature', expect.any(FormData));
    expect((put.mock.calls[0]![1] as FormData).get('signature')).toBeInstanceOf(File);
    expect(onSaved).toHaveBeenCalledWith({
      hasSignature: true,
      updatedAt: '2026-12-13T11:00:00.000Z',
    });
    expect(screen.getByRole('img', { name: 'Your signature on file' })).toBeInTheDocument();
  });
});
