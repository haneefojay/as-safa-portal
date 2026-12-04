import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '@/lib/api-client';
import { LoginForm, loginErrorMessage } from './login-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, refresh: vi.fn() }),
}));

const apiError = (status: number, code: string) => new ApiError({ status, code, message: '' });

describe('loginErrorMessage', () => {
  it('never says whether the Login ID exists', () => {
    expect(loginErrorMessage(apiError(401, 'INVALID_CREDENTIALS'))).toBe(
      'Incorrect login details.',
    );
  });

  it('gives the same lockout advice for 423 and 429', () => {
    const lockout = 'Too many attempts. Try again in 15 minutes or ask the school office.';
    expect(loginErrorMessage(apiError(423, 'ACCOUNT_TEMPORARILY_LOCKED'))).toBe(lockout);
    expect(loginErrorMessage(apiError(429, 'RATE_LIMITED'))).toBe(lockout);
  });
});

describe('LoginForm', () => {
  beforeEach(() => {
    replace.mockReset();
    vi.restoreAllMocks();
  });

  it('asks for both fields before calling the API', async () => {
    const post = vi.spyOn(apiClient, 'post');
    render(<LoginForm next={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter your Login ID.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('shows the generic error, clears the password and keeps the Login ID', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(apiError(401, 'INVALID_CREDENTIALS'));
    render(<LoginForm next={null} />);
    await userEvent.type(screen.getByLabelText('Login ID'), 'ASA/2026/001');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-one{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect login details.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Login ID')).toHaveValue('ASA/2026/001');
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });

  it('sends a first login to the change-password form', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({
      user: { id: 'x', role: 'STUDENT', displayName: 'Aisha Bello', mustChangePassword: true },
    });
    render(<LoginForm next="/student/results" />);
    await userEvent.type(screen.getByLabelText('Login ID'), 'ASA/2026/001');
    await userEvent.type(screen.getByLabelText('Password'), 'k7Pm2x{Enter}');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/change-password'));
  });

  it('follows a safe next path for the right role', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({
      user: { id: 'x', role: 'ADMIN', displayName: 'Musa Ibrahim', mustChangePassword: false },
    });
    render(<LoginForm next="/admin/students?page=2" />);
    await userEvent.type(screen.getByLabelText('Login ID'), 'musa.ibrahim');
    await userEvent.type(screen.getByLabelText('Password'), 'Abuja-Sunrise-42{Enter}');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/admin/students?page=2'));
  });
});
