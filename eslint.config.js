const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  js.configs.recommended,
  { files: ['test/**/*.mjs'], languageOptions: { globals: { ...globals.node } } },
  {
    files: ['src/js/**/*.js', 'test/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    rules: { 'no-var': 'error', 'prefer-const': 'warn' },
  },
];
