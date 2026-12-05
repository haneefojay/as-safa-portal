import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { reportCardFileName } from './file-name';
import { ReportCardActions } from './report-card-actions';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/lib/download', () => ({ downloadFile: vi.fn() }));
const download = vi.mocked(downloadFile);

const TERM_ID = '8b1f3c2e-6a4d-4e2f-9c1b-2d3e4f5a6b7c';

function setup() {
  window.history.replaceState(null, '', `/student/results/${TERM_ID}`);
  render(<ReportCardActions pdfPath={`/me/results/${TERM_ID}/pdf`} fallbackName="card.pdf" />);
  return userEvent.setup();
}

describe('ReportCardActions', () => {
  beforeEach(() => {
    download.mockReset();
    replace.mockReset();
  });

  it('downloads the PDF from the given path', async () => {
    download.mockResolvedValue('Bello_Aisha_First_Term_2026-2027.pdf');
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(download).toHaveBeenCalledWith(`/me/results/${TERM_ID}/pdf`, 'card.pdf');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends a student whose session ended to the login page, coming back here', async () => {
    download.mockRejectedValue(
      new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Session ended' }),
    );
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(replace).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent(`/student/results/${TERM_ID}`)}`,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains any other failure beside the buttons', async () => {
    download.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'x' }));
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not find that/i);
    expect(replace).not.toHaveBeenCalled();
  });

  it('prints the page', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledOnce();
  });
});

describe('reportCardFileName', () => {
  it('names the file like the API does', () => {
    expect(
      reportCardFileName({
        student: { surname: 'Bello', otherNames: 'Aisha Zainab' },
        term: { name: 'First Term', sessionName: '2026/2027' },
      }),
    ).toBe('Bello_Aisha_First_Term_2026-2027.pdf');
  });
});
