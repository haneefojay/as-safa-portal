import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ENQUIRY_RATE_LIMIT,
  ENQUIRY_RATE_WINDOW_SECONDS,
  type Enquiry as EnquiryItem,
  type EnquiryCreate,
  type EnquiryList,
  type EnquiryListQuery,
  type EnquiryReceived,
  type EnquiryUpdate,
  toSkipTake,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { EnvService } from '../../config/env.service';
import { type Enquiry, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { PublicRateLimiter } from '../parent-links/public-rate-limit.service';

function toItem(row: Enquiry): EnquiryItem {
  return {
    id: row.id,
    parentName: row.parentName,
    phone: row.phone,
    email: row.email,
    childName: row.childName,
    classOfInterest: row.classOfInterest as EnquiryItem['classOfInterest'], // Written from the enum.
    message: row.message,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Admissions enquiries from the website form (BE-8.2). No SMS or email goes to the school (new
 * scope); Admins see new enquiries in the portal and call the family back.
 */
@Injectable()
export class EnquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly limiter: PublicRateLimiter,
    private readonly env: EnvService,
  ) {}

  /**
   * Counted against the IP's hourly limit first, bots included. A filled honeypot gets the same
   * reply as a real enquiry but nothing is stored.
   */
  async create(input: EnquiryCreate, ip: string | undefined): Promise<EnquiryReceived> {
    const clientIp = ip ?? 'unknown';
    await this.limiter.hit(
      `rate:enquiries:${clientIp}`,
      ENQUIRY_RATE_LIMIT,
      ENQUIRY_RATE_WINDOW_SECONDS,
    );
    if (input.website?.trim()) return { received: true };
    await this.prisma.enquiry.create({
      data: {
        parentName: input.parentName,
        phone: input.phone,
        email: input.email,
        childName: input.childName,
        classOfInterest: input.classOfInterest,
        message: input.message,
        ipHash: this.hashIp(clientIp),
      },
    });
    return { received: true };
  }

  async list(query: EnquiryListQuery): Promise<EnquiryList> {
    const where: Prisma.EnquiryWhereInput = query.status ? { status: query.status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    return { items: rows.map(toItem), page: query.page, pageSize: query.pageSize, total };
  }

  async update(auth: AuthContext, id: string, input: EnquiryUpdate): Promise<EnquiryItem> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.enquiry.findUnique({ where: { id }, select: { status: true } });
      if (!current) throw notFound();
      const row = await tx.enquiry.update({ where: { id }, data: { status: input.status } });
      if (current.status !== input.status) {
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.ENQUIRY_STATUS_CHANGED,
          entityType: AuditEntity.ENQUIRY,
          entityId: id,
          before: { status: current.status },
          after: { status: input.status },
        });
      }
      return toItem(row);
    });
  }

  /**
   * Keyed hash of the sender's IP, so repeated abuse can be matched without storing the address.
   * A plain sha256 of an IPv4 address can be reversed by trying all 2³² addresses; a key stops
   * that. The key is derived from CREDENTIALS_ENCRYPTION_KEY with a purpose label.
   */
  private hashIp(ip: string): string {
    return createHmac('sha256', this.env.get('CREDENTIALS_ENCRYPTION_KEY'))
      .update(`enquiry-ip:${ip}`)
      .digest('hex');
  }
}
