import { AFFECTIVE_TRAITS, daysAbsent, isValidTraitValue } from './conduct.js';
import { saveConductRequestSchema } from './schemas/conduct.js';
import { upgradeReportCard } from './schemas/report-card.js';

describe('affective domain and attendance', () => {
  it('lists the six traits in template order', () => {
    expect(AFFECTIVE_TRAITS.map((t) => t.label)).toEqual([
      'Punctuality',
      'Neatness',
      'Honesty',
      'Cooperation',
      'Attentiveness',
      'Leadership',
    ]);
  });

  it.each([
    [1, true],
    [10, true],
    [0, false],
    [11, false],
    [7.5, false],
  ])('trait value %p valid: %p', (value, valid) => {
    expect(isValidTraitValue(value)).toBe(valid);
  });

  it('computes days absent, never below zero, null when a figure is missing', () => {
    expect(daysAbsent(62, 58)).toBe(4);
    expect(daysAbsent(60, 61)).toBe(0);
    expect(daysAbsent(null, 58)).toBeNull();
    expect(daysAbsent(62, null)).toBeNull();
  });

  it('rejects out-of-range traits and repeated students', () => {
    const row = {
      enrollmentId: '6f1c3a3e-9a4b-4c1e-8d2a-1b2c3d4e5f60',
      daysPresent: 50,
      punctuality: 11,
      neatness: null,
      honesty: null,
      cooperation: null,
      attentiveness: null,
      leadership: null,
    };
    expect(saveConductRequestSchema.safeParse({ rows: [row] }).success).toBe(false);
    const ok = { ...row, punctuality: 8 };
    expect(saveConductRequestSchema.safeParse({ rows: [ok] }).success).toBe(true);
    expect(saveConductRequestSchema.safeParse({ rows: [ok, ok] }).success).toBe(false);
  });
});

describe('upgradeReportCard', () => {
  it('fills the v2 fields of a v1 snapshot', () => {
    const v1 = {
      schemaVersion: 1,
      school: {
        name: 'As-Safa Academy',
        motto: null,
        address: 'Agbara',
        phone: null,
        logoUrl: null,
      },
      subjects: [
        {
          subjectId: 'a',
          name: 'Mathematics',
          test1: 15,
          test2: 14,
          exam: 50,
          total: 79,
          grade: 'A',
          remark: 'Excellent',
          classAverage: 60,
        },
      ],
      comments: { classTeacher: 'Good.', principal: 'Well done.' },
      show: { position: true, classAverage: true, grade: true, principalComment: true },
    };
    const card = upgradeReportCard(v1);
    expect(card.schemaVersion).toBe(2);
    expect(card.school.tagline).toBeNull();
    expect(card.subjects[0]).toEqual(
      expect.objectContaining({ name: 'Mathematics', position: null }),
    );
    expect(card.subjects[0]).not.toHaveProperty('remark');
    expect(card.comments).toEqual({ classTeacher: 'Good.', head: 'Well done.' });
    expect(card.attendance).toEqual({ opened: null, present: null, absent: null });
    expect(card.affective).toEqual([]);
    expect(card.show).toEqual({ position: true, classAverage: true, grade: true });
    expect(card.photo).toBeNull();
  });

  it('gives a v2 snapshot no photo, whatever is stored (ADR-0023)', () => {
    const v2 = { schemaVersion: 2, photo: 'data:image/jpeg;base64,AAAA' };
    expect(upgradeReportCard(v2).photo).toBeNull();
    expect(upgradeReportCard({ schemaVersion: 2 }).photo).toBeNull();
  });
});
