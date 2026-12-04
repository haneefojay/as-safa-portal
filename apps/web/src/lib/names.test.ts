import { describe, expect, it } from 'vitest';
import { fullName, listName } from './names';

describe('names', () => {
  it('lists by surname', () => {
    expect(listName({ firstName: 'Aisha', middleName: 'Zainab', lastName: 'Bello' })).toBe(
      'Bello, Aisha',
    );
  });

  it('writes the full name in order and skips a missing middle name', () => {
    expect(fullName({ firstName: 'Aisha', middleName: 'Zainab', lastName: 'Bello' })).toBe(
      'Aisha Zainab Bello',
    );
    expect(fullName({ firstName: 'Tunde', middleName: null, lastName: 'Adeyemi' })).toBe(
      'Tunde Adeyemi',
    );
  });
});
