import {
  SETTING_DEFAULTS,
  SETTING_KEYS,
  settingSchemas,
  updateSettingsRequestSchema,
} from './settings.js';
import { countSegments, renderSmsTemplate } from './sms.js';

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

describe('sms.resultsUpdatedTemplate (BE-6.3)', () => {
  it('defaults to the ADR-0020 wording, which fits one SMS with a real link', () => {
    expect(SETTING_DEFAULTS['sms.resultsUpdatedTemplate']).toBe(
      "{firstName}'s {term} results have been updated: {link}",
    );
    const text = renderSmsTemplate(SETTING_DEFAULTS['sms.resultsUpdatedTemplate'], {
      firstName: 'Oluwatobiloba',
      term: 'Second Term',
      link: `https://asafaacademy.com.ng/r/${'x'.repeat(22)}`,
    });
    expect(countSegments(text)).toMatchObject({ encoding: 'GSM7', segments: 1 });
  });
});
