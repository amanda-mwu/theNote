const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  { ignores: ['node_modules/', 'dist/', 'android/', 'ios/', '.expo/', 'coverage/', 'supabase/', 'site/', '.maestro/'] },
  expo,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Node programs, not part of the app: nothing is replaced at build time.
    files: ['scripts/**', 'tests/**', '*.config.{js,ts}'],
    languageOptions: { globals: { Buffer: 'readonly', process: 'readonly' } },
    rules: { 'expo/no-env-var-destructuring': 'off', 'expo/no-dynamic-env-var': 'off' },
  },
  {
    // Letter text, codes and tokens must never reach a log.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'error',
      // Accounts have no passwords. The review account signs in through src/data/auth.ts only.
      'no-restricted-syntax': [
        'error',
        { selector: 'MemberExpression[property.name=/^(signInWithPassword|signUp|updateUser|resetPasswordForEmail)$/]', message: 'No passwords.' },
      ],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@/data/*', '@/state/*', '@supabase/*', 'expo-sqlite', 'expo-secure-store'], message: 'Screens import from @/data only.' }] },
      ],
    },
  },
]);
