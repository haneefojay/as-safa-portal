import { ENQUIRY_RETENTION_MONTHS } from '@asafa/shared';
import { type PrismaService } from '../../infra/prisma/prisma.service';

/** The cut-off for the 12-month retention rule (security doc). */
export function enquiryRetentionCutoff(now = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - ENQUIRY_RETENTION_MONTHS);
  return cutoff;
}

/**
 * Maintenance job `enquiries.expire` (daily): enquiries are personal data of members of the
 * public, kept 12 months after they arrive, then deleted.
 */
export async function expireEnquiries(
  prisma: PrismaService,
  now = new Date(),
): Promise<{ enquiries: number }> {
  const { count } = await prisma.enquiry.deleteMany({
    where: { createdAt: { lt: enquiryRetentionCutoff(now) } },
  });
  return { enquiries: count };
}
