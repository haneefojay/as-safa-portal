/** Longest slug before a `-2` style suffix, so URLs stay readable. */
export const SLUG_MAX_LENGTH = 80;

/**
 * URL slug from a title: lower case ASCII letters, digits and single hyphens.
 * Accents are dropped ("Café" → "cafe"); anything else becomes a hyphen. A title with no
 * letters or digits gives "post", so a slug is never empty.
 */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'post';
}

/**
 * The first free slug: `base`, then `base-2`, `base-3`… `taken` holds the slugs already used
 * that start with `base`.
 */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
