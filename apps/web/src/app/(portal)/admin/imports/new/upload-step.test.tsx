import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { uploadWithProgress } from '@/lib/upload';
import { UploadStep } from './upload-step';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/upload', () => ({ uploadWithProgress: vi.fn() }));
const upload = vi.mocked(uploadWithProgress);

function setup() {
  const user = userEvent.setup({ applyAccept: false });
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <UploadStep type="STUDENTS" />
    </QueryClientProvider>,
  );
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  return { user, input };
}

function xlsx(name = 'JSS1 list.xlsx', size?: number): File {
  const file = new File(['PK'], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('UploadStep', () => {
  beforeEach(() => {
    push.mockReset();
    upload.mockReset();
  });

  it('refuses a .csv and a file over 5 MB before uploading anything', async () => {
    const { user, input } = setup();

    await user.upload(input, new File(['a,b'], 'pupils.csv', { type: 'text/csv' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not an \.xlsx file/);

    await user.upload(input, xlsx('big.xlsx', 6 * 1024 * 1024));
    expect(screen.getByRole('alert')).toHaveTextContent('That file is 6.0 MB. The limit is 5 MB');
    expect(upload).not.toHaveBeenCalled();
  });

  it('uploads the file as "file" and opens the review', async () => {
    upload.mockResolvedValue({ id: 'b1' });
    const { user, input } = setup();

    await user.upload(input, xlsx());

    expect(upload).toHaveBeenCalledWith(
      'POST',
      '/imports/students',
      expect.any(FormData),
      expect.any(Function),
    );
    const body = upload.mock.calls[0]![2];
    expect((body.get('file') as File).name).toBe('JSS1 list.xlsx');
    expect(push).toHaveBeenCalledWith('/admin/imports/b1');
  });

  it('shows the API’s reason when it cannot read the file', async () => {
    upload.mockRejectedValue(
      new ApiError({
        status: 400,
        code: 'INVALID_FILE',
        message: 'No header row found. The first row must hold the column names.',
      }),
    );
    const { user, input } = setup();

    await user.upload(input, xlsx());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This file could not be used.');
    expect(alert).toHaveTextContent('No header row found.');
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeEnabled();
  });
});
