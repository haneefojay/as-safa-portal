import { AUDIT_ACTIONS } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { AUDIT_ACTION_LABELS, AUDIT_ACTION_OPTIONS, auditChanges, auditTarget } from './audit';

describe('audit labels', () => {
  it('names every action and leaves failed logins out of the filter', () => {
    for (const action of AUDIT_ACTIONS) expect(AUDIT_ACTION_LABELS[action]).toBeTruthy();
    expect(AUDIT_ACTION_OPTIONS.map((option) => option.value)).not.toContain('auth.login.failed');
  });
});

describe('auditChanges', () => {
  it('shows a score.changed entry as the three components, marking the changed ones', () => {
    const changes = auditChanges({
      action: 'score.changed',
      before: { test1: 12, test2: null, exam: 40 },
      after: { test1: 15, test2: 'ABS', exam: 40 },
    });
    expect(changes).toEqual([
      { label: 'Test 1', before: '12', after: '15', changed: true },
      { label: 'Test 2', before: '–', after: 'ABS', changed: true },
      { label: 'Exam', before: '40', after: '40', changed: false },
    ]);
  });

  it('reads absent flags and a first entry with no before', () => {
    const changes = auditChanges({
      action: 'score.changed',
      before: null,
      after: { test1: null, test1Absent: true, test2: 18, exam: null },
    });
    expect(changes.map((change) => `${change.before}→${change.after}`)).toEqual([
      '–→ABS',
      '–→18',
      '–→–',
    ]);
    expect(changes.map((change) => change.changed)).toEqual([true, true, false]);
  });

  it('lists only the fields that changed, with readable names and values', () => {
    expect(
      auditChanges({
        action: 'student.updated',
        before: { middleName: null, homeAddress: '1 Old Road', firstName: 'Aisha' },
        after: { middleName: 'Zainab', homeAddress: '12 Igbesa Road', firstName: 'Aisha' },
      }),
    ).toEqual([
      { label: 'Middle name', before: 'empty', after: 'Zainab', changed: true },
      { label: 'Home address', before: '1 Old Road', after: '12 Igbesa Road', changed: true },
    ]);
  });

  it('leaves out record ids, which mean nothing to a reader', () => {
    expect(
      auditChanges({
        action: 'assignment.ended',
        before: { classId: '6cf96cc9-3c45-439c-8d2b-dc6339a45725', endedAt: null },
        after: { endedAt: '2026-12-04T12:42:31.196Z' },
      }).map((change) => change.label),
    ).toEqual(['Ended at']);
  });

  it('has nothing to show when no values were recorded', () => {
    expect(auditChanges({ action: 'user.password.reset', before: null, after: null })).toEqual([]);
  });
});

describe('auditTarget', () => {
  it('links students and teachers to their profiles', () => {
    const id = '45121c42-c7b6-49ca-8e4d-763787dfbd53';
    expect(auditTarget({ entityType: 'Teacher', entityId: id })).toEqual({
      label: 'Teacher',
      href: `/admin/teachers/${id}`,
    });
    expect(auditTarget({ entityType: 'Student', entityId: id }).href).toBe(`/admin/students/${id}`);
    expect(auditTarget({ entityType: 'User', entityId: id })).toEqual({
      label: 'Account',
      href: null,
    });
  });
});
