import { normaliseHeader } from '@asafa/shared';
import { headerIndex } from './column';
import { studentsMapping } from './students.mapping';
import { teachersMapping } from './teachers.mapping';

describe('import mappings', () => {
  it.each([
    ['students', studentsMapping],
    ['teachers', teachersMapping],
  ])('%s: every header and alias maps to one column', (_name, mapping) => {
    expect(() => headerIndex(mapping)).not.toThrow();
  });

  it('reads the roadmap aliases for students', () => {
    const index = headerIndex(studentsMapping);
    const field = (header: string) => index.get(normaliseHeader(header))?.field;
    expect(field('adm no')).toBe('admissionNumber');
    expect(field('Admission No')).toBe('admissionNumber');
    expect(field('ADMISSION NUMBER')).toBe('admissionNumber');
    expect(field('student id')).toBe('studentNumber');
    expect(field('Student No')).toBe('studentNumber');
    expect(field('DOB')).toBe('dateOfBirth');
    expect(field('Date of Birth')).toBe('dateOfBirth');
    expect(field('parent phone')).toBe('parentPhone');
    expect(field('Guardian Phone')).toBe('parentPhone');
    expect(field("Parent's phone number")).toBe('parentPhone');
  });

  it('requires the brief §5.3 columns; Middle name, Department and Residency are optional', () => {
    const optional = studentsMapping.columns.filter((c) => !c.requiredColumn).map((c) => c.label);
    expect(optional).toEqual(['Middle name', 'Department', 'Residency']);
  });

  it('detects an alias clash', () => {
    const clash = {
      sheetName: 'X',
      columns: [
        { ...teachersMapping.columns[0]!, aliases: ['phone'] },
        teachersMapping.columns[3]!,
      ],
    };
    expect(() => headerIndex(clash)).toThrow(/maps to both/);
  });
});
