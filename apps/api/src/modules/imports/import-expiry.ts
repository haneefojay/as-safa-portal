import { Prisma } from '../../generated/prisma/client';
import { type PrismaService } from '../../infra/prisma/prisma.service';

/**
 * Maintenance job `imports.expire` (hourly, BE-3.3). Staged personal data is kept 24 hours
 * (security doc): staged batches past `expiresAt` become EXPIRED, and the rows of every batch
 * past `expiresAt`, committed ones included, are deleted. Summaries and results are kept.
 */
export async function expireImportBatches(
  prisma: PrismaService,
  now = new Date(),
): Promise<{ expired: number; cleared: number }> {
  const expired = await prisma.importBatch.updateMany({
    where: { status: 'STAGED', expiresAt: { lte: now } },
    data: { status: 'EXPIRED', rows: Prisma.DbNull },
  });
  const cleared = await prisma.importBatch.updateMany({
    where: {
      status: 'COMMITTED',
      expiresAt: { lte: now },
      NOT: { rows: { equals: Prisma.DbNull } },
    },
    data: { rows: Prisma.DbNull },
  });
  return { expired: expired.count, cleared: cleared.count };
}
