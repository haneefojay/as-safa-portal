import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-client';
import { applyApiErrors } from './form-errors';

const FIELDS = ['admissionNumber', 'studentNumber'] as const;

describe('applyApiErrors', () => {
  it('puts a 409 duplicate on its field and asks for no form message', () => {
    const setFieldError = vi.fn();
    const error = new ApiError({
      status: 409,
      code: 'DUPLICATE_FIELD',
      message: 'This Login ID is already used by another account.',
      details: [
        { path: ['admissionNumber'], message: 'This Login ID is already used by another account.' },
      ],
    });
    expect(applyApiErrors(error, FIELDS, setFieldError)).toBeNull();
    expect(setFieldError).toHaveBeenCalledWith(
      'admissionNumber',
      'This Login ID is already used by another account.',
    );
  });

  it('returns a form message when a detail names a field the form does not show', () => {
    const setFieldError = vi.fn();
    const error = new ApiError({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Some details need fixing.',
      details: [
        { path: ['studentNumber'], message: 'Required.' },
        { path: ['classId'], message: 'Choose a class.' },
      ],
    });
    expect(applyApiErrors(error, FIELDS, setFieldError)).toBe('Some details need fixing.');
    expect(setFieldError).toHaveBeenCalledOnce();
  });

  it('returns the friendly message for errors without details', () => {
    const error = new ApiError({ status: 0, code: 'NETWORK_ERROR', message: '' });
    expect(applyApiErrors(error, FIELDS, vi.fn())).toMatch(/internet connection/);
  });
});
