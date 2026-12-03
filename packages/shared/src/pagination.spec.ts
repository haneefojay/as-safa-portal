import { paginationQuerySchema, parseSort, toSkipTake } from './pagination.js';

describe('paginationQuerySchema', () => {
  it('applies defaults', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
  });

  it('coerces query strings', () => {
    expect(
      paginationQuerySchema.parse({ page: '3', pageSize: '50', q: ' ade ', sort: '-createdAt' }),
    ).toEqual({
      page: 3,
      pageSize: 50,
      q: 'ade',
      sort: '-createdAt',
    });
  });

  it('drops an empty search', () => {
    expect(paginationQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
  });

  it.each([
    { page: '0' },
    { page: 'abc' },
    { pageSize: '101' },
    { pageSize: '0' },
    { sort: 'name;drop' },
  ])('rejects %p', (input) => {
    expect(paginationQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('parseSort', () => {
  it('parses ascending and descending', () => {
    expect(parseSort('lastName')).toEqual({ field: 'lastName', direction: 'asc' });
    expect(parseSort('-createdAt')).toEqual({ field: 'createdAt', direction: 'desc' });
    expect(parseSort(undefined)).toBeNull();
  });
});

describe('toSkipTake', () => {
  it('converts page numbers to offsets', () => {
    expect(toSkipTake({ page: 1, pageSize: 25 })).toEqual({ skip: 0, take: 25 });
    expect(toSkipTake({ page: 3, pageSize: 10 })).toEqual({ skip: 20, take: 10 });
  });
});
