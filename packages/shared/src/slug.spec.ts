import { SLUG_MAX_LENGTH, slugify, uniqueSlug } from './slug.js';

describe('slugify', () => {
  it.each([
    ['Inter-House Sports 2026', 'inter-house-sports-2026'],
    ['  PTA Meeting: Friday 4pm!  ', 'pta-meeting-friday-4pm'],
    ["Children's Day & Prize-Giving", 'childrens-day-and-prize-giving'],
    ['Café Ẹ̀kọ́ résumé', 'cafe-eko-resume'],
    ['---', 'post'],
    ['🎉', 'post'],
  ])('%s → %s', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('keeps long titles readable and never ends in a hyphen', () => {
    const slug = slugify(`${'word '.repeat(40)}end`);
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('uniqueSlug', () => {
  it('adds the first free numeric suffix', () => {
    expect(uniqueSlug('news', new Set())).toBe('news');
    expect(uniqueSlug('news', new Set(['news']))).toBe('news-2');
    expect(uniqueSlug('news', new Set(['news', 'news-2', 'news-3']))).toBe('news-4');
  });
});
