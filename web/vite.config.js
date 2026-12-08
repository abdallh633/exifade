import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { cspPlugin } from './csp.config.js';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/, so this must match the repo name.
  base: '/metascrub/',
  plugins: [cspPlugin()],
  // Shown in the footer.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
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
