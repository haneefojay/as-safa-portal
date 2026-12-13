import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  type PublicSchool,
  Role,
  SETTING_DEFAULTS,
  SETTING_KEYS,
  type SettingKey,
  type Settings,
  type SettingValue,
  SUPER_ADMIN_ONLY_SETTINGS,
  settingSchemas,
  type UpdateSettingsRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { detectImageType } from '../students/photo';
import { normaliseLogo, type UploadedLogo } from './logo';

type Db = PrismaService | Tx;

/** Internal key: the logo's storage key. Set only by `PUT /settings/logo`. */
const LOGO_KEY = 'school.logoKey';

/** Public files are served by PublicFilesController at this prefix (ADR-0018). */
export const PUBLIC_FILES_PREFIX = '/api/v1/public/files/';

/**
 * School settings (BE-4.1). One row per key; missing keys use `SETTING_DEFAULTS`. A stored
 * value that no longer parses (schema tightened later) also falls back to the default.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
  ) {}

  async getAll(db: Db = this.prisma): Promise<Settings> {
    const rows = await db.schoolSetting.findMany({ where: { key: { in: SETTING_KEYS } } });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    const settings = { ...SETTING_DEFAULTS };
    for (const key of SETTING_KEYS) {
      if (!stored.has(key)) continue;
      const parsed = settingSchemas[key].safeParse(stored.get(key));
      if (parsed.success) (settings as Record<SettingKey, unknown>)[key] = parsed.data;
    }
    return settings;
  }

  async get<K extends SettingKey>(key: K, db: Db = this.prisma): Promise<SettingValue<K>> {
    const row = await db.schoolSetting.findUnique({ where: { key } });
    if (!row) return SETTING_DEFAULTS[key];
    const parsed = settingSchemas[key].safeParse(row.value);
    return parsed.success ? (parsed.data as SettingValue<K>) : SETTING_DEFAULTS[key];
  }

  /** Partial update; one `settings.changed` audit row with the before/after of changed keys. */
  async update(auth: AuthContext, patch: UpdateSettingsRequest): Promise<Settings> {
    const keys = SETTING_KEYS.filter((key) => patch[key] !== undefined);
    if (auth.role !== Role.SUPER_ADMIN) {
      const forbidden = keys.filter((key) => SUPER_ADMIN_ONLY_SETTINGS.includes(key));
      if (forbidden.length > 0) {
        throw new AppException(
          403,
          ErrorCode.FORBIDDEN,
          'Only the Super Admin can change the Admin limit.',
          forbidden.map((key) => ({ path: [key], message: 'Super Admin only' })),
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const current = await this.getAll(tx);
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const key of keys) {
        const value = patch[key];
        if (JSON.stringify(value) === JSON.stringify(current[key])) continue;
        before[key] = current[key];
        after[key] = value;
        await tx.schoolSetting.upsert({
          where: { key },
          create: { key, value: value as Prisma.InputJsonValue, updatedById: auth.userId },
          update: { value: value as Prisma.InputJsonValue, updatedById: auth.userId },
        });
      }
      if (Object.keys(after).length > 0) {
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.SETTINGS_CHANGED,
          entityType: AuditEntity.SCHOOL_SETTING,
          before: before as Prisma.InputJsonValue,
          after: after as Prisma.InputJsonValue,
        });
      }
      return this.getAll(tx);
    });
  }

  async publicSchool(): Promise<PublicSchool> {
    const [settings, logoKey] = await Promise.all([this.getAll(), this.logoKey()]);
    return {
      name: settings['school.name'],
      tagline: settings['school.tagline'],
      motto: settings['school.motto'],
      address: settings['school.address'],
      phone: settings['school.phone'],
      logoUrl: logoKey ? `${PUBLIC_FILES_PREFIX}${logoKey.replace(/^public\//, '')}` : null,
    };
  }

  async logoKey(db: Db = this.prisma): Promise<string | null> {
    const row = await db.schoolSetting.findUnique({ where: { key: LOGO_KEY } });
    return typeof row?.value === 'string' ? row.value : null;
  }

  /** PNG or JPEG, re-encoded to PNG (keeps transparency), stored as a public file. */
  async setLogo(auth: AuthContext, file: UploadedLogo | undefined): Promise<PublicSchool> {
    if (!file || file.size === 0) {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'Choose a logo to upload.');
    }
    const type = detectImageType(file.buffer);
    if (type !== 'png' && type !== 'jpeg') {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'The logo must be a PNG or JPEG image.');
    }
    let png: Buffer;
    try {
      png = await normaliseLogo(file.buffer);
    } catch {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'This image could not be read. Try another file.',
      );
    }
    const key = `public/logo/${randomUUID()}.png`;
    await this.storage.put(key, png);
    const previous = await this.prisma.$transaction(async (tx) => {
      const old = await this.logoKey(tx);
      await tx.schoolSetting.upsert({
        where: { key: LOGO_KEY },
        create: { key: LOGO_KEY, value: key, updatedById: auth.userId },
        update: { value: key, updatedById: auth.userId },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.SETTINGS_CHANGED,
        entityType: AuditEntity.SCHOOL_SETTING,
        entityId: LOGO_KEY,
        meta: { logo: old ? 'replaced' : 'added' },
      });
      return old;
    });
    if (previous) await this.storage.delete(previous);
    return this.publicSchool();
  }
}
