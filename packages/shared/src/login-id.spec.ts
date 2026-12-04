import {
  admissionNumberSchema,
  adminUsernameSchema,
  normaliseLoginId,
  teacherNumberSchema,
} from './login-id.js';

describe('normaliseLoginId', () => {
  it('turns any Nigerian mobile format into E.164 (so a typed phone never matches an ID)', () => {
    expect(normaliseLoginId('0803 123 4567')).toBe('+2348031234567');
    expect(normaliseLoginId('8031234567')).toBe('+2348031234567');
    expect(normaliseLoginId('+2348031234567')).toBe('+2348031234567');
  });

  it('uppercases admission numbers (students)', () => {
    expect(normaliseLoginId('asa/2020/001')).toBe('ASA/2020/001');
    expect(normaliseLoginId('  Asa/2020/001 ')).toBe('ASA/2020/001');
  });

  it('uppercases usernames (Admins)', () => {
    expect(normaliseLoginId('superadmin')).toBe('SUPERADMIN');
    expect(normaliseLoginId('SuperAdmin')).toBe(normaliseLoginId('superADMIN'));
  });

  it('returns an empty string for blank input', () => {
    expect(normaliseLoginId('')).toBe('');
    expect(normaliseLoginId('   ')).toBe('');
  });

  it('is idempotent', () => {
    for (const input of ['0803 123 4567', 'asa/2020/001', 'admin']) {
      const once = normaliseLoginId(input);
      expect(normaliseLoginId(once)).toBe(once);
    }
  });
});

describe('identifier schemas', () => {
  it('Teacher ID: 2–20 letters, digits, - and /, uppercased', () => {
    expect(teacherNumberSchema.parse(' asa/t/014 ')).toBe('ASA/T/014');
    expect(teacherNumberSchema.parse('t1')).toBe('T1');
    expect(teacherNumberSchema.safeParse('T').success).toBe(false);
    expect(teacherNumberSchema.safeParse('T 001').success).toBe(false);
    expect(teacherNumberSchema.safeParse('a'.repeat(21)).success).toBe(false);
  });

  it('rejects identifiers that look like phone numbers', () => {
    expect(teacherNumberSchema.safeParse('08031234567').success).toBe(false);
    expect(admissionNumberSchema.safeParse('08031234567').success).toBe(false);
    expect(adminUsernameSchema.safeParse('8031234567').success).toBe(false);
  });

  it('Admin username: 3–30 letters, digits, dot, underscore', () => {
    expect(adminUsernameSchema.parse('mrs.bello_2')).toBe('MRS.BELLO_2');
    expect(adminUsernameSchema.safeParse('ab').success).toBe(false);
    expect(adminUsernameSchema.safeParse('bad-name').success).toBe(false);
  });

  it('Admission Number accepts the usual school formats', () => {
    expect(admissionNumberSchema.parse('asa/2020/001')).toBe('ASA/2020/001');
    expect(admissionNumberSchema.parse('2020-045')).toBe('2020-045');
  });
});
