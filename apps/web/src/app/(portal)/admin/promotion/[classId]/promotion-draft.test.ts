import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { ids, jss1a, ss3a } from '../fixtures';
import {
  buildPayload,
  changedStudents,
  draftFrom,
  markAllGraduated,
  replacedByMarkAll,
  rowErrorsFrom,
  rowProblem,
  setNextClass,
  setOutcome,
} from './promotion-draft';

describe('promotion draft', () => {
  it('starts from the saved decisions and has nothing to save', () => {
    const data = jss1a();
    const draft = draftFrom(data);
    expect(draft.get(ids.aisha)).toEqual({ outcome: null, nextClassId: null });
    expect(draft.get(ids.tunde)).toEqual({ outcome: 'PROMOTED', nextClassId: ids.jss2a });
    expect(changedStudents(data, draft)).toEqual([]);
  });

  it('pre-fills the suggested class for Promoted and the same class for Repeating', () => {
    const data = jss1a();
    let draft = setOutcome(data, draftFrom(data), ids.aisha, 'PROMOTED');
    expect(draft.get(ids.aisha)).toEqual({ outcome: 'PROMOTED', nextClassId: ids.jss2a });
    draft = setOutcome(data, draft, ids.aisha, 'REPEATED');
    expect(draft.get(ids.aisha)).toEqual({ outcome: 'REPEATED', nextClassId: ids.jss1a });
  });

  it('clears the next class for Graduated and Withdrawn, and ignores a class choice then', () => {
    const data = jss1a();
    let draft = setOutcome(data, draftFrom(data), ids.tunde, 'WITHDRAWN');
    expect(draft.get(ids.tunde)).toEqual({ outcome: 'WITHDRAWN', nextClassId: null });
    draft = setNextClass(draft, ids.tunde, ids.jss2b);
    expect(draft.get(ids.tunde)?.nextClassId).toBeNull();
  });

  it('keeps an earlier promotion choice when switching back to Promoted', () => {
    const data = jss1a();
    let draft = setNextClass(draftFrom(data), ids.tunde, ids.jss2b);
    draft = setOutcome(data, draft, ids.tunde, 'REPEATED');
    draft = setOutcome(data, draft, ids.tunde, 'PROMOTED');
    // The saved decision (JSS2 A), not the discarded edit.
    expect(draft.get(ids.tunde)).toEqual({ outcome: 'PROMOTED', nextClassId: ids.jss2a });
  });

  it('never changes an applied decision', () => {
    const data = jss1a();
    const draft = setOutcome(data, draftFrom(data), ids.chiamaka, 'PROMOTED');
    expect(draft.get(ids.chiamaka)?.outcome).toBe('REPEATED');
    expect(markAllGraduated(data, draft).get(ids.chiamaka)?.outcome).toBe('REPEATED');
  });

  it('sends only the changed rows', () => {
    const data = jss1a();
    let draft = setOutcome(data, draftFrom(data), ids.aisha, 'REPEATED');
    draft = setNextClass(draft, ids.tunde, ids.jss2a); // unchanged
    expect(buildPayload(data, draft)).toEqual({
      decisions: [{ enrollmentId: ids.aisha, outcome: 'REPEATED', nextClassId: ids.jss1a }],
    });
  });

  it('flags Promoted without a next class (the last class has no suggestion)', () => {
    const data = ss3a();
    const draft = setOutcome(data, draftFrom(data), ids.aisha, 'PROMOTED');
    expect(rowProblem(ids.aisha, draft.get(ids.aisha))).toBe(
      'Choose the class the student moves to.',
    );
    expect(rowProblem(ids.tunde, draft.get(ids.tunde))).toBeNull();
  });

  it('marks every open student as graduated', () => {
    const data = ss3a();
    const payload = buildPayload(data, markAllGraduated(data, draftFrom(data)));
    expect(payload.decisions.map((d) => [d.outcome, d.nextClassId])).toEqual([
      ['GRADUATED', null],
      ['GRADUATED', null],
    ]);
  });

  it('counts saved, unapplied decisions that mark-all would replace', () => {
    expect(replacedByMarkAll(jss1a())).toBe(1);
    expect(replacedByMarkAll(ss3a())).toBe(0);
  });

  it('maps API row errors back to students', () => {
    const payload = {
      decisions: [
        { enrollmentId: ids.aisha, outcome: 'PROMOTED' as const, nextClassId: ids.jss2a },
        { enrollmentId: ids.tunde, outcome: 'PROMOTED' as const, nextClassId: ids.jss2a },
      ],
    };
    const error = new ApiError({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Some decisions could not be saved.',
      details: [
        { path: ['decisions', 1, 'enrollmentId'], message: 'This student is no longer active.' },
      ],
    });
    expect([...rowErrorsFrom(error, payload)]).toEqual([
      [ids.tunde, 'This student is no longer active.'],
    ]);
  });
});
