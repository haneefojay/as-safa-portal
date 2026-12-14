/**
 * Values that cannot be CSS variables (browser chrome colour in <meta name="theme-color">).
 * Keep in step with `--brand-600` in src/styles/tokens.css.
 */
export const BRAND_THEME_COLOUR = '#2E73B8';

/** Website browser bar colour: the flyer's navy, `--brand-900` in src/styles/site-theme.css. */
export const SITE_THEME_COLOUR = '#0B1A2D';

/**
 * Website colours for images drawn on the server (the Open Graph image), where CSS variables do
 * not exist. Keep in step with src/styles/site-theme.css (tokens.test.ts checks).
 */
export const SITE_IMAGE_COLOURS = {
  navy: SITE_THEME_COLOUR,
  gold: '#CDAD82',
  cream: '#F8F1E9',
  white: '#FFFFFF',
} as const;
