import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { auditLogListSchema, auditLogQuerySchema, toSkipTake } from '@asafa/shared';
import { Roles } from '../../common/decorators/auth.decorators';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { auditEntityLabels, labelKey } from './audit-labels';

class AuditLogQueryDto extends createZodDto(auditLogQuerySchema) {}
class AuditLogListDto extends createZodDto(auditLogListSchema) {}

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({ summary: 'Audit log, newest first, filtered and paginated' })
  @ZodResponse({ type: AuditLogListDto })
  async list(@Query() query: AuditLogQueryDto): Promise<AuditLogListDto> {
    const where: Prisma.AuditLogWhereInput = {
      actorUserId: query.actorUserId,
      action: query.action,
      entityType: query.entityType,
      entityId: query.entityId,
      at: query.from || query.to ? { gte: query.from, lt: query.to } : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        include: { actor: { select: { id: true, role: true, displayName: true, loginId: true } } },
        ...toSkipTake(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const labels = await auditEntityLabels(this.prisma, rows);
    return {
      items: rows.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        actor: row.actor
          ? {
              id: row.actor.id,
              role: row.actor.role,
              displayName: row.actor.displayName ?? row.actor.loginId,
            }
          : null,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        entityLabel: row.entityId
          ? (labels.get(labelKey(row.entityType, row.entityId)) ?? null)
          : null,
        before: row.before,
        after: row.after,
        meta: row.meta,
        ip: row.ip,
        requestId: row.requestId,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}
