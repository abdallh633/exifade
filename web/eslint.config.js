import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'playwright-report/', 'test-results/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      // __APP_VERSION__ is replaced at build time (vite.config.js `define`).
      globals: { ...globals.browser, __APP_VERSION__: 'readonly' },
    },
  },
  {
    files: [
      'vite.config.js',
      'csp.config.js',
      'eslint.config.js',
      'playwright.config.js',
      'playwright.live.config.js',
      'scripts/**/*.mjs',
      'e2e/**/*.js',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  // Metadata is attacker-controlled: text must go in through textContent, never as HTML.
  // There are no exceptions in src/ (Leaflet's own attribution HTML is inside the library).
  {
    files: ['src/**/*.js'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['innerHTML', 'outerHTML'].map((property) => ({
          property,
          message: 'Use textContent / el() from ui/dom.js: never parse text as HTML.',
        })),
        ...['insertAdjacentHTML', 'createContextualFragment'].map((property) => ({
          property,
          message: 'Builds DOM from an HTML string: not allowed.',
        })),
        ...['write', 'writeln'].map((property) => ({
          object: 'document',
          property,
          message: 'Builds DOM from an HTML string: not allowed.',
        })),
      ],
      'no-restricted-globals': [
        'error',
        { name: 'DOMParser', message: 'Parses HTML: not allowed in src/.' },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  // Turns off style rules that would fight with Prettier.
  prettier,
];
