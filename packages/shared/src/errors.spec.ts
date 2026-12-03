import { ErrorCode, apiErrorSchema } from './errors.js';

describe('apiErrorSchema', () => {
  it('accepts the ADR-0004 error shape', () => {
    const body = {
      error: {
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Test 1 must be between 0 and 20.',
        details: [{ path: ['rows', 3, 'test1'], message: 'Must be at most 20' }],
        requestId: 'req_1',
      },
    };
    expect(apiErrorSchema.parse(body)).toEqual(body);
  });

  it('rejects a body without a code', () => {
    expect(apiErrorSchema.safeParse({ error: { message: 'x' } }).success).toBe(false);
  });
});
