import { describe, expect, it } from 'vitest';
import { notRestoredLabel } from './teacher-profile';

describe('notRestoredLabel', () => {
  it('says which class or subject was not given back, and why', () => {
    expect(
      notRestoredLabel({
        kind: 'TEACHING',
        className: 'JSS2',
        subjectName: 'Mathematics',
        reason: 'ALREADY_ASSIGNED',
        heldBy: 'Adebayo Okon',
      }),
    ).toBe('JSS2, Mathematics: Adebayo Okon has it now');
    expect(
      notRestoredLabel({
        kind: 'CLASS_TEACHER',
        className: 'JSS1',
        subjectName: null,
        reason: 'CLASS_INACTIVE',
        heldBy: null,
      }),
    ).toBe('JSS1 class teacher: the class is deactivated');
  });
});
