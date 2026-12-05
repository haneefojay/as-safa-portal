import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type Request, type Response } from 'express';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { type ApiError, ErrorCode, type ErrorDetail } from '@asafa/shared';
import { safeLogUrl } from '../logging/safe-log-url';
import { AppException } from './app.exception';

interface Mapped {
  status: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
}

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  423: ErrorCode.LOCKED,
  429: ErrorCode.RATE_LIMITED,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

function zodDetails(error: ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((part) => (typeof part === 'number' ? part : String(part))),
    message: issue.message,
  }));
}

/** Duck-typed so the filter does not depend on the generated Prisma client. */
function prismaErrorCode(exception: unknown): string | null {
  if (
    exception instanceof Error &&
    exception.name === 'PrismaClientKnownRequestError' &&
    'code' in exception &&
    typeof exception.code === 'string'
  ) {
    return exception.code;
  }
  return null;
}

/** Express/body-parser errors carry a 4xx `status` and `expose: true`. */
function exposedClientError(exception: unknown): number | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const { status, expose } = exception as { status?: unknown; expose?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500 && expose === true
    ? status
    : null;
}

export function mapException(exception: unknown): Mapped {
  if (exception instanceof ZodValidationException) {
    const zodError = exception.getZodError();
    return {
      status: HttpStatus.BAD_REQUEST,
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Some fields are not valid.',
      details: zodError instanceof ZodError ? zodDetails(zodError) : undefined,
    };
  }

  if (exception instanceof ZodError) {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Some fields are not valid.',
      details: zodDetails(exception),
    };
  }

  if (exception instanceof AppException) {
    return {
      status: exception.getStatus(),
      code: exception.code,
      message: exception.message,
      details: exception.details,
    };
  }

  const prismaCode = prismaErrorCode(exception);
  if (prismaCode === 'P2002') {
    return {
      status: HttpStatus.CONFLICT,
      code: ErrorCode.CONFLICT,
      message: 'A record with these details already exists.',
    };
  }
  if (prismaCode === 'P2025') {
    return { status: HttpStatus.NOT_FOUND, code: ErrorCode.NOT_FOUND, message: 'Not found.' };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status < 500) {
      return {
        status,
        code: CODE_BY_STATUS[status] ?? ErrorCode.BAD_REQUEST,
        message: exception.message,
      };
    }
  }

  const clientStatus = exposedClientError(exception);
  if (clientStatus !== null) {
    return {
      status: clientStatus,
      code: CODE_BY_STATUS[clientStatus] ?? ErrorCode.BAD_REQUEST,
      message: 'The request could not be read.',
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: ErrorCode.INTERNAL_ERROR,
    message: 'Something went wrong. Please try again.',
  };
}

/** Produces the ADR-0004 error shape for every error. Never sends a stack trace. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: unknown }>();
    const res = http.getResponse<Response>();
    const mapped = mapException(exception);
    const requestId = typeof req.id === 'string' ? req.id : undefined;

    if (mapped.status >= 500) {
      this.logger.error(
        { err: exception, requestId, path: safeLogUrl(req.path) },
        'Unhandled error while processing request',
      );
    }

    const body: ApiError = {
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details ? { details: mapped.details } : {}),
        ...(requestId ? { requestId } : {}),
      },
    };
    res.status(mapped.status).json(body);
  }
}
