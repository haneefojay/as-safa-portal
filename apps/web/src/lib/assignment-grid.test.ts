import type { SchoolClass } from '@asafa/shared';
import { describe, expect, it } from 'vitest';
import { buildAssignmentGrid, bySchoolOrder, initials } from './assignment-grid';

const cls = (id: string, name: string, level: SchoolClass['level'], sortOrder: number) => ({
  id,
  name,
  level,
  sortOrder,
  isActive: true,
});
const jss1 = cls('c-jss1', 'JSS1', 'JSS', 1);
const ss1 = cls('c-ss1', 'SS1', 'SSS', 1);
const primary1 = cls('c-p1', 'Primary 1', 'PRIMARY', 5);

describe('initials', () => {
  it('takes the first and last name', () => {
    expect(initials('Chinedu Okafor')).toBe('CO');
    expect(initials('  Funmilayo  Grace Adeyemi ')).toBe('FA');
    expect(initials('musa')).toBe('M');
    expect(initials('')).toBe('');
  });
});

describe('bySchoolOrder', () => {
  it('orders by level before the class order', () => {
    expect([ss1, jss1, primary1].sort(bySchoolOrder).map((c) => c.name)).toEqual([
      'Primary 1',
      'JSS1',
      'SS1',
    ]);
  });
});

describe('buildAssignmentGrid', () => {
  const offerings = [
    {
      schoolClass: jss1,
      subjects: [
        { subjectId: 's-eng', name: 'English Language' },
        { subjectId: 's-bsc', name: 'Basic Science' },
      ],
    },
    {
      schoolClass: ss1,
      subjects: [
        { subjectId: 's-eng', name: 'English Language' },
        { subjectId: 's-chem', name: 'Chemistry' },
      ],
    },
  ];

  it('shows teachers, gaps and subjects a class does not offer', () => {
    const grid = buildAssignmentGrid(offerings, [
      { classId: 'c-jss1', subjectId: 's-eng', teacherId: 't-1', teacherName: 'Ngozi Eze' },
      { classId: 'c-ss1', subjectId: 's-chem', teacherId: 't-2', teacherName: 'Chinedu Okafor' },
      // An assignment for a subject the class no longer offers is not shown.
      { classId: 'c-ss1', subjectId: 's-bsc', teacherId: 't-2', teacherName: 'Chinedu Okafor' },
    ]);

    expect(grid.subjects.map((s) => s.name)).toEqual([
      'English Language',
      'Basic Science',
      'Chemistry',
    ]);
    expect(grid.rows[0]!.cells).toEqual([
      { kind: 'assigned', teacherId: 't-1', teacherName: 'Ngozi Eze', initials: 'NE' },
      { kind: 'gap' },
      { kind: 'none' },
    ]);
    expect(grid.rows[1]!.cells.map((c) => c.kind)).toEqual(['gap', 'none', 'assigned']);
    expect(grid.rows.map((r) => r.gaps)).toEqual([1, 1]);
    expect(grid.gaps).toBe(2);
    expect(grid.teachers.map((t) => t.teacherName)).toEqual(['Chinedu Okafor', 'Ngozi Eze']);
  });

  it('is empty without classes', () => {
    expect(buildAssignmentGrid([], [])).toEqual({ subjects: [], rows: [], gaps: 0, teachers: [] });
  });
});
