import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  CLASS_LEVELS,
  type ClassLevel,
  DEFAULT_GRADE_BANDS,
  type GradeBand,
  type GradeBandList,
  type GradeBandSet,
  type ReplaceGradeBandsRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';

type Db = PrismaService | Tx;

const toBand = (row: GradeBand): GradeBand => ({
  minScore: row.minScore,
  maxScore: row.maxScore,
  grade: row.grade,
  remark: row.remark,
});

/** Grade bands per class level (BE-4.1, Q8). A level with no rows uses the Q8 defaults. */
@Injectable()
export class GradeBandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Every level's bands, highest first. */
  async allLevels(db: Db = this.prisma): Promise<Map<ClassLevel, GradeBand[]>> {
    const rows = await db.gradeBand.findMany({ orderBy: [{ level: 'asc' }, { sortOrder: 'asc' }] });
    const byLevel = new Map<ClassLevel, GradeBand[]>();
    for (const level of CLASS_LEVELS) {
      const bands = rows.filter((row) => row.level === level).map(toBand);
      byLevel.set(level, bands.length > 0 ? bands : DEFAULT_GRADE_BANDS.map((b) => ({ ...b })));
    }
    return byLevel;
  }

  async forLevel(level: ClassLevel, db: Db = this.prisma): Promise<GradeBand[]> {
    const rows = await db.gradeBand.findMany({ where: { level }, orderBy: { sortOrder: 'asc' } });
    return rows.length > 0 ? rows.map(toBand) : DEFAULT_GRADE_BANDS.map((b) => ({ ...b }));
  }

  async list(level?: ClassLevel): Promise<GradeBandList> {
    const all = await this.allLevels();
    const levels = level ? [level] : CLASS_LEVELS;
    return { items: levels.map((l) => ({ level: l, bands: all.get(l) ?? [] })) };
  }

  /** Replace one level's bands (already validated by the request schema). Audited. */
  async replace(auth: AuthContext, body: ReplaceGradeBandsRequest): Promise<GradeBandSet> {
    const bands = [...body.bands]
      .map((band) => ({ ...band, grade: band.grade.toUpperCase() }))
      .sort((a, b) => b.minScore - a.minScore);
    return this.prisma.$transaction(async (tx) => {
      const before = await this.forLevel(body.level, tx);
      await tx.gradeBand.deleteMany({ where: { level: body.level } });
      await tx.gradeBand.createMany({
        data: bands.map((band, index) => ({ level: body.level, ...band, sortOrder: index + 1 })),
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.SETTINGS_CHANGED,
        entityType: AuditEntity.GRADE_BAND,
        entityId: body.level,
        before: before.map((b) => ({ ...b })),
        after: bands.map((b) => ({ ...b })),
      });
      return { level: body.level, bands };
    });
  }
}
