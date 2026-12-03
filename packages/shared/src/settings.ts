import { z } from 'zod';

/**
 * School settings (typed keys). BE-4.1 adds the `SchoolSetting` table and the rest of the
 * keys; until then the API reads these defaults.
 */
export const settingSchemas = {
  'limits.maxAdmins': z.number().int().min(1).max(10),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

export const SETTING_DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  'limits.maxAdmins': 3,
};
