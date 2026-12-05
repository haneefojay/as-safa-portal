import { describe, expect, it } from 'vitest';
import { ids, preview, sessions } from '../fixtures';
import { applySummary, missingByClass, skippedLabel, targetSessions } from './rollover';

describe('rollover helpers', () => {
  it('offers only sessions that start after the source, nearest first', () => {
    const from = sessions[1]!;
    const later = { ...sessions[0]!, id: 'x', name: '2028/2029', startDate: '2028-09-11' };
    expect(targetSessions([later, ...sessions], from).map((s) => s.name)).toEqual([
      '2027/2028',
      '2028/2029',
    ]);
    expect(targetSessions(sessions, sessions[0]!)).toEqual([]);
  });

  it('groups students without a decision by class, with a link when the class is known', () => {
    const student = (enrollmentId: string, className: string) => ({
      enrollmentId,
      studentId: enrollmentId,
      admissionNumber: 'ASA/2026/010',
      firstName: 'Ifeoma',
      lastName: 'Nwosu',
      className,
    });
    const groups = missingByClass(
      [student('1', 'JSS1 A'), student('2', 'Primary 6'), student('3', 'JSS1 A')],
      new Map([['JSS1 A', ids.jss1a]]),
    );
    expect(groups.map((g) => [g.className, g.classId, g.students.length])).toEqual([
      ['JSS1 A', ids.jss1a, 2],
      ['Primary 6', null, 1],
    ]);
  });

  it('states the consequence with real numbers', () => {
    expect(applySummary(preview())).toBe(
      'This will move 32 students into 2027/2028, mark 6 as graduated and mark 2 as withdrawn (their logins are revoked). 2026/2027 classes are closed but their results stay viewable. This cannot be undone.',
    );
    expect(applySummary(preview({ graduated: 0, withdrawn: 0 }))).toMatch(
      /^This will move 32 students into 2027\/2028\. /,
    );
  });

  it('names a skipped assignment', () => {
    const base = {
      className: 'JSS2 A',
      teacherName: 'Adebayo Okon',
      reason: 'TEACHER_LEFT' as const,
    };
    expect(skippedLabel({ ...base, kind: 'TEACHING', subjectName: 'Mathematics' })).toBe(
      'JSS2 A, Mathematics (Adebayo Okon)',
    );
    expect(skippedLabel({ ...base, kind: 'CLASS_TEACHER', subjectName: null })).toBe(
      'JSS2 A class teacher (Adebayo Okon)',
    );
  });
});
