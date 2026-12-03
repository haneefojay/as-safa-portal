import { type ArgumentsHost, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { ErrorCode } from '@asafa/shared';
import { AllExceptionsFilter, mapException } from './all-exceptions.filter';
import { AppException } from './app.exception';

function prismaError(code: string): Error {
  const error = new Error('Prisma failure with internal details');
  error.name = 'PrismaClientKnownRequestError';
  Object.assign(error, { code });
  return error;
}

function zodErrorFor(input: unknown) {
  const result = z
    .object({ rows: z.array(z.object({ test1: z.number().max(20) })) })
    .safeParse(input);
  if (result.success) throw new Error('expected a Zod error');
  return result.error;
}

describe('mapException', () => {
  it('maps a validation pipe error to 400 with details', () => {
    const mapped = mapException(new ZodValidationException(zodErrorFor({ rows: [{ test1: 25 }] })));
    expect(mapped.status).toBe(400);
    expect(mapped.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(mapped.details).toEqual([{ path: ['rows', 0, 'test1'], message: expect.any(String) }]);
  });

  it('maps a raw ZodError to 400 with details', () => {
    const mapped = mapException(zodErrorFor({ rows: 'x' }));
    expect(mapped.status).toBe(400);
    expect(mapped.details?.[0]?.path).toEqual(['rows']);
  });

  it('maps Prisma P2002 (unique constraint) to 409', () => {
    expect(mapException(prismaError('P2002'))).toMatchObject({
      status: 409,
      code: ErrorCode.CONFLICT,
    });
  });

  it('maps Prisma P2025 (record not found) to 404', () => {
    expect(mapException(prismaError('P2025'))).toMatchObject({
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
  });

  it('keeps the code and message of an AppException', () => {
    expect(mapException(new AppException(423, ErrorCode.LOCKED, 'Results are published.'))).toEqual(
      {
        status: 423,
        code: ErrorCode.LOCKED,
        message: 'Results are published.',
        details: undefined,
      },
    );
  });

  it('maps Nest HTTP exceptions by status', () => {
    expect(mapException(new NotFoundException())).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(mapException(new ForbiddenException())).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('maps unknown errors to 500 with a generic message', () => {
    const mapped = mapException(new Error('connection string postgres://user:secret@db'));
    expect(mapped).toEqual({
      status: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Something went wrong. Please try again.',
    });
  });

  it('treats other Prisma errors as 500', () => {
    expect(mapException(prismaError('P1001')).status).toBe(500);
  });
});

describe('AllExceptionsFilter', () => {
  function run(exception: unknown) {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ id: 'req_test', path: '/api/v1/x' }),
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;
    const filter = new AllExceptionsFilter();
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
    filter.catch(exception, host);
    return { status, body: json.mock.calls[0]?.[0] as Record<string, unknown> };
  }

  it('writes the ADR-0004 shape with the request ID', () => {
    const { status, body } = run(prismaError('P2002'));
    expect(status).toHaveBeenCalledWith(409);
    expect(body).toEqual({
      error: {
        code: 'CONFLICT',
        message: 'A record with these details already exists.',
        requestId: 'req_test',
      },
    });
  });

  it('never puts a stack trace or internal message in a 500 body', () => {
    const error = new Error('secret internals');
    const { status, body } = run(error);
    expect(status).toHaveBeenCalledWith(500);
    const text = JSON.stringify(body);
    expect(text).not.toContain('secret internals');
    expect(text).not.toContain('stack');
    expect(text).not.toContain('at ');
  });
});
