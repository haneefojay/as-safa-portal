import { HttpException } from '@nestjs/common';
import { type ErrorCode, type ErrorDetail } from '@asafa/shared';

/** Throw from services for a specific error code: `new AppException(423, ErrorCode.LOCKED, '...')`. */
export class AppException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }
}
