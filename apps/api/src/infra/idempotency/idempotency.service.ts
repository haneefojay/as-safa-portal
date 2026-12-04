import { createHash } from 'node:crypto';
import { Global, Injectable, Module } from '@nestjs/common';
import { z } from 'zod';
import { ErrorCode } from '@asafa/shared';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../http/app.exception';
import { PrismaService } from '../prisma/prisma.service';

/** ADR-0004: keys are kept with their response for 24 hours. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

const keySchema = z.uuid();

export interface IdempotentRequest {
  userId: string;
  /** Method and concrete path, e.g. `POST /imports/<id>/commit`. */
  route: string;
  /** The `Idempotency-Key` header. Required: 400 if missing or not a UUID. */
  key: string | undefined;
  body: unknown;
}

/** Stable JSON (sorted keys) so `{a,b}` and `{b,a}` hash the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

/**
 * Runs a bulk or SMS-sending action at most once per `Idempotency-Key` (ADR-0004).
 * - New key: the key is claimed, the action runs, its result is stored and returned.
 * - Same key and body again: the stored result is returned; the action does not run.
 * - Same key, different body: 409 `IDEMPOTENCY_KEY_REUSED`.
 * - Same key while the first request is still running: 409 `CONFLICT`.
 * If the action throws, the claim is removed so a retry with the same key runs it again.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(request: IdempotentRequest, action: () => Promise<T>): Promise<T> {
    const parsedKey = keySchema.safeParse(request.key);
    if (!parsedKey.success) {
      throw new AppException(
        400,
        ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        'Send an Idempotency-Key header (a UUID) with this request.',
      );
    }
    const key = parsedKey.data;
    const requestHash = createHash('sha256').update(canonical(request.body)).digest('hex');
    const where = {
      userId_route_key: { userId: request.userId, route: request.route, key },
    };

    const existing = await this.prisma.idempotencyKey.findUnique({ where });
    if (existing && existing.expiresAt <= new Date()) {
      await this.prisma.idempotencyKey.deleteMany({ where: { id: existing.id } });
    } else if (existing) {
      return this.replay<T>(existing, requestHash);
    }

    let claimId: string;
    try {
      const claim = await this.prisma.idempotencyKey.create({
        data: {
          key,
          userId: request.userId,
          route: request.route,
          requestHash,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        },
        select: { id: true },
      });
      claimId = claim.id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await this.prisma.idempotencyKey.findUnique({ where });
      if (!raced) throw error;
      return this.replay<T>(raced, requestHash);
    }

    let result: T;
    try {
      result = await action();
    } catch (error) {
      await this.prisma.idempotencyKey.deleteMany({ where: { id: claimId } });
      throw error;
    }
    await this.prisma.idempotencyKey.update({
      where: { id: claimId },
      data: { responseStatus: 200, responseBody: result as Prisma.InputJsonValue },
    });
    return result;
  }

  private replay<T>(
    row: { requestHash: string; responseStatus: number | null; responseBody: unknown },
    requestHash: string,
  ): T {
    if (row.requestHash !== requestHash) {
      throw new AppException(
        409,
        ErrorCode.IDEMPOTENCY_KEY_REUSED,
        'This Idempotency-Key was already used for a different request.',
      );
    }
    if (row.responseStatus === null) {
      throw new AppException(
        409,
        ErrorCode.CONFLICT,
        'The first request with this Idempotency-Key is still running. Wait and try again.',
      );
    }
    return row.responseBody as T;
  }

  /** Maintenance: delete keys past their 24 hours. */
  async deleteExpired(now = new Date()): Promise<number> {
    const { count } = await this.prisma.idempotencyKey.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    return count;
  }
}

@Global()
@Module({ providers: [IdempotencyService], exports: [IdempotencyService] })
export class IdempotencyModule {}
