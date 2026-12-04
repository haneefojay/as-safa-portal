import { CLASS_LEVELS, DEFAULT_GRADE_BANDS } from '@asafa/shared';
import { type PrismaClient } from '../generated/prisma/client';

/**
 * BE-4 development data: the Q8 default grade bands for every level that has none. Settings
 * need no rows (defaults apply, including the comment bank).
 */
export async function seedGradeBands(prisma: PrismaClient): Promise<string> {
  let levels = 0;
  for (const level of CLASS_LEVELS) {
    if ((await prisma.gradeBand.count({ where: { level } })) > 0) continue;
    await prisma.gradeBand.createMany({
      data: DEFAULT_GRADE_BANDS.map((band, index) => ({ level, ...band, sortOrder: index + 1 })),
    });
    levels += 1;
  }
  return levels > 0
    ? `Seeded default grade bands for ${levels} levels.`
    : 'Grade bands already set.';
}
