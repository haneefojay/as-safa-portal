import { Injectable } from '@nestjs/common';
import { AuditAction, AuditEntity, type Broadsheet, type BroadsheetDetail } from '@asafa/shared';
import { safeFileName } from '../../common/http/file-response';
import { type AuthContext } from '../../common/http/auth-context';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { toBroadsheet } from './broadsheet';
import { buildBroadsheetWorkbook } from './broadsheet-excel';
import { renderBroadsheet } from './render/broadsheet.renderer';
import { ReportCardService } from './report-card.service';

export interface BroadsheetFile {
  fileName: string;
  body: Buffer;
}

/**
 * The class broadsheet (BE-5.3): on screen, in Excel and as a PDF, all from one `Broadsheet`
 * built from the report cards' class computation, so the three show identical numbers.
 * Admins only (Q11 default); callers are role-checked by the controller.
 */
@Injectable()
export class BroadsheetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportCards: ReportCardService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Unknown class or term → 404 (results-scope). */
  async build(classId: string, termId: string, detail: BroadsheetDetail): Promise<Broadsheet> {
    const { term, roster, computed } = await this.reportCards.buildClassViewModels(classId, termId);
    const [settings, publication] = await Promise.all([
      this.settings.getAll(),
      this.prisma.resultPublication.findUnique({
        where: { classId_termId: { classId, termId } },
        select: { status: true },
      }),
    ]);
    return toBroadsheet({
      schoolName: settings['school.name'],
      term,
      roster,
      computed,
      detail,
      published: publication?.status === 'PUBLISHED',
    });
  }

  async excel(
    auth: AuthContext,
    classId: string,
    termId: string,
    detail: BroadsheetDetail,
  ): Promise<BroadsheetFile> {
    const sheet = await this.build(classId, termId, detail);
    const body = await buildBroadsheetWorkbook(sheet);
    await this.recordExport(auth, sheet, 'broadsheet-xlsx');
    return { fileName: this.fileName(sheet, 'xlsx'), body };
  }

  async pdf(
    auth: AuthContext,
    classId: string,
    termId: string,
    detail: BroadsheetDetail,
  ): Promise<BroadsheetFile> {
    const sheet = await this.build(classId, termId, detail);
    const body = await renderBroadsheet(sheet);
    await this.recordExport(auth, sheet, 'broadsheet-pdf');
    return { fileName: this.fileName(sheet, 'pdf'), body };
  }

  /** `JSS2_A_First_Term_2026-2027_broadsheet.xlsx` */
  private fileName(sheet: Broadsheet, extension: string): string {
    return safeFileName(
      [sheet.class.name, sheet.term.name, sheet.term.sessionName, 'broadsheet'],
      extension,
    );
  }

  /** Every student's results leave the portal: audited (AGENTS.md, exports). */
  private async recordExport(auth: AuthContext, sheet: Broadsheet, kind: string): Promise<void> {
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        actor: { userId: auth.userId, role: auth.role },
        action: AuditAction.EXPORT_DOWNLOADED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: sheet.class.id,
        meta: { export: kind, termId: sheet.term.id, detail: sheet.detail },
      }),
    );
  }
}
