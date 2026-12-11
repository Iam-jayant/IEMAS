// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'coverage/*', 'supabase/functions/**/index.ts', '.expo/*'],
  },
  {
    rules: {
      // TypeScript (`npm run typecheck`) already fails on unresolved imports, and
      // the import resolver mis-reads glob characters such as "(" in the project
      // path ("Lemken Energy Monitor (LEM)"). typescript-eslint recommends
      // disabling this rule in TS projects.
      'import/no-unresolved': 'off',
      // Logging goes through src/lib/logger.ts so release builds stay quiet.
      'no-console': 'error',
      eqeqeq: ['error', 'smart'],
      'no-restricted-imports': [
        'error',
        {
          // Screens use the DataSource abstraction, never transport directly.
          paths: [
            {
              name: 'lucide-react-native',
              message: "Import icons from '@/ui/icons' (deep imports keep the bundle small).",
            },
          ],
          patterns: [
            { group: ['**/data/live/*', '**/data/demo/*'], message: 'Use useDataSource() / data hooks instead.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/data/**', '**/__tests__/**', 'jest.setup.ts', 'src/ui/icons.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // Node CLI scripts (icon + license generators): console output is the point.
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { Buffer: 'readonly', process: 'readonly', console: 'readonly' } },
    rules: { 'no-console': 'off' },
  },
  {
    // jest.mock factories are hoisted above imports; require() is the documented pattern.
    files: ['jest.setup.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);
