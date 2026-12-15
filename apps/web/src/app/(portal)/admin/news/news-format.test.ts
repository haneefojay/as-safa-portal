import { describe, expect, it } from 'vitest';
import { applyFormat, insertImage } from './news-format';

describe('applyFormat', () => {
  it('wraps the selection in bold and keeps it selected', () => {
    const edit = applyFormat('Sports day', 0, 6, 'bold');
    expect(edit.value).toBe('**Sports** day');
    expect(edit.value.slice(edit.selectionStart, edit.selectionEnd)).toBe('Sports');
  });

  it('inserts a selected placeholder when nothing is selected', () => {
    const edit = applyFormat('Hello ', 6, 6, 'italic');
    expect(edit.value).toBe('Hello _italic text_');
    expect(edit.value.slice(edit.selectionStart, edit.selectionEnd)).toBe('italic text');
  });

  it('makes the current line a heading, and toggles it back', () => {
    const value = 'Intro\nResults day\nMore';
    const on = applyFormat(value, 8, 8, 'heading');
    expect(on.value).toBe('Intro\n## Results day\nMore');
    const off = applyFormat(on.value, 10, 10, 'heading');
    expect(off.value).toBe(value);
  });

  it('turns every selected line into a list item', () => {
    const edit = applyFormat('Pens\nBooks\nBag', 0, 14, 'list');
    expect(edit.value).toBe('- Pens\n- Books\n- Bag');
  });

  it('builds a link and selects the address to type', () => {
    const edit = applyFormat('See the calendar', 8, 16, 'link');
    expect(edit.value).toBe('See the [calendar](https://)');
    expect(edit.value.slice(edit.selectionStart, edit.selectionEnd)).toBe('https://');
  });
});

describe('insertImage', () => {
  const url = '/api/v1/public/files/news/0b8e8a54-6a4f-4d8e-9a51-2f0c2d9b8f11.webp';

  it('puts the image on its own paragraph in the middle of text', () => {
    const edit = insertImage('First.Second.', 6, url, 'Pupils at assembly');
    expect(edit.value).toBe(`First.\n\n![Pupils at assembly](${url})\n\nSecond.`);
  });

  it('adds no blank lines at the start of an empty post', () => {
    expect(insertImage('', 0, url, 'Hall').value).toBe(`![Hall](${url})`);
  });

  it('removes square brackets from the description', () => {
    expect(insertImage('', 0, url, 'Prize [1]').value).toBe(`![Prize 1](${url})`);
  });
});
