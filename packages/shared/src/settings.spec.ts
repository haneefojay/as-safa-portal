import {
  SETTING_DEFAULTS,
  SETTING_KEYS,
  settingSchemas,
  updateSettingsRequestSchema,
} from './settings.js';

describe('settings', () => {
  it('has a valid default for every key', () => {
    for (const key of SETTING_KEYS) {
      expect(settingSchemas[key].safeParse(SETTING_DEFAULTS[key]).success).toBe(true);
    }
  });

  it('validates a partial update per key and strips unknown keys', () => {
    expect(updateSettingsRequestSchema.parse({ 'reportCard.showGrade': false, nope: 1 })).toEqual({
      'reportCard.showGrade': false,
    });
    expect(updateSettingsRequestSchema.safeParse({ 'limits.maxAdmins': 0 }).success).toBe(false);
    expect(updateSettingsRequestSchema.safeParse({ 'school.name': '  ' }).success).toBe(false);
  });

  it('rejects an empty update', () => {
    expect(updateSettingsRequestSchema.safeParse({}).success).toBe(false);
  });
});
