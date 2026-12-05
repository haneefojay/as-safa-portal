import { describe, expect, it } from 'vitest';
import { bankProblems, bankToSave, toBankLines } from './comment-bank';

describe('comment bank', () => {
  it('saves trimmed lines and drops blank ones', () => {
    expect(bankToSave(toBankLines(['  Well done. ', '', '   ', 'Keep it up.']))).toEqual([
      'Well done.',
      'Keep it up.',
    ]);
  });

  it('flags lines over 200 characters and repeats', () => {
    const lines = toBankLines(['Well done.', 'well done.', 'x'.repeat(205), '']);
    const problems = bankProblems(lines);
    expect(problems[lines[1]!.key]).toBe('This suggestion is already in the list.');
    expect(problems[lines[2]!.key]).toBe('5 characters too long (205 of 200).');
    expect(Object.keys(problems)).toHaveLength(2);
  });
});
