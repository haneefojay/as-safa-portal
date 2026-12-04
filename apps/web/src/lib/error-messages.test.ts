import { ErrorCode } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, ClientErrorCode } from './api-client';
import { friendlyMessage, messageForCode } from './error-messages';

function apiError(code: string, message = 'Server message', status = 400) {
  return new ApiError({ status, code, message });
}

describe('friendlyMessage', () => {
  it('has a plain-English message for every shared and client error code', () => {
    for (const code of [...Object.values(ErrorCode), ...Object.values(ClientErrorCode)]) {
      const message = messageForCode(code);
      expect(message, code).toMatch(/^[A-Z].*\.$/);
      expect(message, code).not.toMatch(/!/);
    }
  });

  it('keeps the API message when it describes the exact problem', () => {
    expect(friendlyMessage(apiError('VALIDATION_FAILED', 'Test 1 must be between 0 and 20.'))).toBe(
      'Test 1 must be between 0 and 20.',
    );
    expect(
      friendlyMessage(
        apiError('DUPLICATE_FIELD', 'Admission Number ASA/2026/0142 is already used.'),
      ),
    ).toBe('Admission Number ASA/2026/0142 is already used.');
  });

  it('uses our wording for generic and security-sensitive codes', () => {
    expect(friendlyMessage(apiError('INTERNAL_ERROR', 'TypeError: x is undefined', 500))).toBe(
      'Something went wrong on our side. Try again in a moment.',
    );
    expect(friendlyMessage(apiError('INVALID_CREDENTIALS', 'whatever', 401))).toBe(
      'Incorrect login details.',
    );
    expect(friendlyMessage(apiError('ACCOUNT_TEMPORARILY_LOCKED', '', 423))).toContain(
      '15 minutes',
    );
  });

  it('falls back when the API message for a specific code is empty', () => {
    expect(friendlyMessage(apiError('CONFLICT', '  '))).toBe(messageForCode('CONFLICT'));
  });

  it('shows the API message for a code the web app does not know yet', () => {
    expect(friendlyMessage(apiError('SCORE_OUT_OF_RANGE', 'Exam must be between 0 and 60.'))).toBe(
      'Exam must be between 0 and 60.',
    );
  });

  it('never shows raw errors that are not API errors', () => {
    expect(friendlyMessage(new Error('fetch failed: ECONNRESET'))).toBe(
      messageForCode('INTERNAL_ERROR'),
    );
    expect(friendlyMessage('oops')).toBe(messageForCode('INTERNAL_ERROR'));
  });
});
