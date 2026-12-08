import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/, so this must match the repo name.
  base: '/metascrub/',
  // The worker is an ES module (new Worker(url, { type: 'module' })), so build it as one.
  worker: { format: 'es' },
  server: {
    fs: {
      // Lets the app import ../shared/rules.json and ../fixtures/ from outside web/.
      allow: ['..'],
    },
  },
  test: {
    // Core code is pure (no DOM); tests that need a DOM opt in with a
    // `// @vitest-environment jsdom` comment at the top of the file.
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
