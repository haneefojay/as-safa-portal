import { describe, expect, it } from 'vitest';
import {
  commentReducer,
  commentsToSave,
  initCommentState,
  insertAt,
  unsavedCommentIds,
} from './comment-state';
import { cids, jss2Comments } from './fixtures';

const rows = jss2Comments().rows;

describe('comment state', () => {
  it('saves trimmed changed comments with the comment time as updatedAt; empty clears', () => {
    let state = initCommentState(rows, 'classTeacher', false);
    state = commentReducer(state, { type: 'edit', id: cids.aisha, text: '  Good work. ' });
    state = commentReducer(state, { type: 'edit', id: cids.tunde, text: '' });
    expect(commentsToSave(state)).toEqual([
      { enrollmentId: cids.aisha, classTeacherComment: 'Good work.', updatedAt: null },
      {
        enrollmentId: cids.tunde,
        classTeacherComment: null,
        updatedAt: '2026-12-04T09:00:00.000Z',
      },
    ]);
  });

  it('treats whitespace-only differences as saved, and holds back comments over 500 characters', () => {
    let state = initCommentState(rows, 'classTeacher', false);
    state = commentReducer(state, {
      type: 'edit',
      id: cids.tunde,
      text: 'A hardworking student. ',
    });
    state = commentReducer(state, { type: 'edit', id: cids.aisha, text: 'x'.repeat(501) });
    expect(unsavedCommentIds(state)).toEqual([cids.aisha]);
    expect(commentsToSave(state)).toEqual([]);
  });

  it('writes principal comments with their own field and time', () => {
    let state = initCommentState(rows, 'principal', false);
    state = commentReducer(state, { type: 'edit', id: cids.tunde, text: 'Keep it up.' });
    expect(commentsToSave(state)).toEqual([
      { enrollmentId: cids.tunde, principalComment: 'Keep it up.', updatedAt: null },
    ]);
  });
});

describe('insertAt', () => {
  it('adds spaces only where needed', () => {
    expect(insertAt('', 'Good work.', 0, 0)).toEqual({ text: 'Good work.', cursor: 10 });
    expect(insertAt('Polite.', 'Good work.', 7, 7)).toEqual({
      text: 'Polite. Good work.',
      cursor: 18,
    });
    expect(insertAt('Polite. ', 'Good.', 8, 8)).toEqual({ text: 'Polite. Good.', cursor: 13 });
    expect(insertAt('AB', 'x', 1, 1)).toEqual({ text: 'A x B', cursor: 4 });
  });
});
