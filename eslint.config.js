// Minimal flat ESLint config (no extra plugins). Prettier handles formatting.
export default [
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/package-lock.json'],
  },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // espree cannot track identifiers used only in JSX; build tree-shakes unused.
      'no-unused-vars': 'off',
      'no-undef': 'off',
      'no-console': 'off',
    },
  },
];
