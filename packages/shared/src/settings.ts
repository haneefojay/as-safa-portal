import { z } from 'zod';

/**
 * School settings (BE-4.1): typed keys stored one row per key in `SchoolSetting`. A key with
 * no row uses its default. `comments.bank` was added to the roadmap list for the comment bank
 * ("editable later via settings").
 */
const text = (max: number) => z.string().trim().min(1).max(max);

/** Suggested comments (`comments.bank`): at most this many lines, each at most this long. */
export const COMMENT_BANK_MAX_LINES = 30;
export const COMMENT_BANK_LINE_MAX = 200;

export const settingSchemas = {
  'reportCard.showPosition': z.boolean(),
  'reportCard.showClassAverage': z.boolean(),
  'reportCard.showGrade': z.boolean(),
  /** Student photos on report cards (ADR-0023), where the student has one. */
  'reportCard.showPhoto': z.boolean(),
  /** The head of school's title on the report card ("Head Teacher's remark"). */
  'reportCard.headTitle': text(40),
  'parentLink.requireAdmissionNumber': z.boolean(),
  'limits.maxAdmins': z.number().int().min(1).max(10),
  'school.name': text(120),
  'school.address': text(300),
  'school.motto': z.string().trim().max(160).nullable(),
  /** Optional line under the school name on the report card. */
  'school.tagline': z.string().trim().max(120).nullable(),
  'school.phone': z.string().trim().max(40).nullable(),
  /** `{firstName}`, `{term}` and `{link}` are filled in by BE-6. */
  'sms.resultsTemplate': text(320),
  /** Republish (ADR-0020): parents of students whose results changed. Same placeholders. */
  'sms.resultsUpdatedTemplate': text(320),
  'comments.bank': z.array(text(COMMENT_BANK_LINE_MAX)).max(COMMENT_BANK_MAX_LINES),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;
export type Settings = { [K in SettingKey]: SettingValue<K> };

export const SETTING_KEYS = Object.keys(settingSchemas) as SettingKey[];

/** Only the Super Admin may change these (brief §4: only the Super Admin manages Admins). */
export const SUPER_ADMIN_ONLY_SETTINGS: readonly SettingKey[] = ['limits.maxAdmins'];

export const SETTING_DEFAULTS: Settings = {
  // Q8: positions, averages and grades shown; each can be hidden.
  'reportCard.showPosition': true,
  'reportCard.showClassAverage': true,
  'reportCard.showGrade': true,
  // ADR-0023: off until an Admin turns it on.
  'reportCard.showPhoto': false,
  // Q9 (template, 13 Dec 2026): one head of school for the whole school.
  'reportCard.headTitle': 'Head Teacher',
  // Q19: no second check on parent links.
  'parentLink.requireAdmissionNumber': false,
  'limits.maxAdmins': 3,
  'school.name': 'As-Safa Academy',
  'school.address': 'Agbara-Igbesa, Ogun State', // TODO(content): full postal address
  'school.motto': 'A Journey to Excellence',
  'school.tagline': 'Montessori. English and Arabic speaking.',
  'school.phone': null,
  'sms.resultsTemplate': "{firstName}'s {term} results are ready: {link}",
  'sms.resultsUpdatedTemplate': "{firstName}'s {term} results have been updated: {link}",
  'comments.bank': [
    'An excellent result. Keep it up.',
    'A very good term. Well done.',
    'A good effort. Aim higher next term.',
    'Works hard and is well behaved.',
    'Polite, attentive and helpful in class.',
    'Capable of better results with more effort.',
    'Needs to pay more attention in class.',
    'Should read more at home.',
    'Needs to improve in Mathematics.',
    'Must be more punctual to school.',
    'Should complete homework on time.',
    'A pleasure to teach.',
  ],
};

/**
 * Request body of `PATCH /settings`: any subset of keys, each validated by its own schema.
 * Unknown keys are stripped (ADR-0004).
 */
export const updateSettingsRequestSchema = z
  .object(
    Object.fromEntries(SETTING_KEYS.map((key) => [key, settingSchemas[key].optional()])) as {
      [K in SettingKey]: z.ZodOptional<(typeof settingSchemas)[K]>;
    },
  )
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    'Change at least one setting.',
  );
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;

export const settingsSchema = z.object(settingSchemas);
