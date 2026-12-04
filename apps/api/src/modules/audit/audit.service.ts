import { Injectable } from '@nestjs/common';
import { type AuditAction, type AuditEntity, type Role } from '@asafa/shared';
import { currentRequestContext } from '../../common/http/request-context';
import { type Prisma } from '../../generated/prisma/client';
import { type Tx } from '../../infra/prisma/prisma.service';

export interface AuditActor {
  userId: string;
  role: Role;
}

export interface AuditEntry {
  /** null for system actions. */
  actor: AuditActor | null;
  action: AuditAction;
  entityType: AuditEntity;
  entityId?: string | null;
  /** Never passwords, hashes, tokens or session IDs. Phone numbers masked. */
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  meta?: Prisma.InputJsonValue;
}

/**
 * Append-only audit log (ADR-0009). Always called with the transaction that makes the change,
 * so there is never a change without its audit row.
 */
@Injectable()
export class AuditService {
  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    const { requestId, ip } = currentRequestContext();
    await tx.auditLog.create({
      data: {
        actorUserId: entry.actor?.userId ?? null,
        actorRole: entry.actor?.role ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: entry.before,
        after: entry.after,
        meta: entry.meta,
        ip: ip ?? null,
        requestId: requestId ?? null,
      },
    });
  }

  /** Many rows in one insert (score saves write one row per changed result, ADR-0009). */
  async recordMany(tx: Tx, entries: readonly AuditEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const { requestId, ip } = currentRequestContext();
    await tx.auditLog.createMany({
      data: entries.map((entry) => ({
        actorUserId: entry.actor?.userId ?? null,
        actorRole: entry.actor?.role ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: entry.before,
        after: entry.after,
        meta: entry.meta,
        ip: ip ?? null,
        requestId: requestId ?? null,
      })),
    });
  }
}
