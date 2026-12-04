import asafa from '@asafa/eslint-config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import globals from 'globals';

const HEX_COLOUR = '/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/';
const noRawHex = (selector) => ({
  selector,
  message: 'Use a design token (src/styles/tokens.css via Tailwind) instead of a raw hex colour.',
});

export default [
  { ignores: ['.next/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
  ...nextVitals,
  ...asafa,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    settings: {
      next: { rootDir: import.meta.dirname },
    },
  },
  {
    // FE-0.2: no raw hex in components or pages; colours come from tokens only.
    files: ['src/components/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        noRawHex(`Literal[value=${HEX_COLOUR}]`),
        noRawHex(`TemplateElement[value.raw=${HEX_COLOUR}]`),
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'e2e/**/*.ts', 'vitest.setup.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
];
