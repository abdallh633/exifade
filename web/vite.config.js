import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { cspPlugin, headersPlugin } from './csp.config.js';
import { layoutPlugin } from './layout.config.js';
import { seoPlugin } from './seo.config.js';
import { BASE_PATH, HTML_ENTRIES } from './site.config.js';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  // The site is served from the root of its domain (see site.config.js).
  base: BASE_PATH,
  // Several pages, no client-side routing: an unknown path is a 404, not the home page.
  appType: 'mpa',
  plugins: [layoutPlugin(), cspPlugin(), headersPlugin(), seoPlugin()],
  build: {
    rollupOptions: {
      // A multi-page build: the tool, the guides and the 404 page (site.config.js).
      input: Object.fromEntries(
        HTML_ENTRIES.map((path) => [
          path.replace(/\/$/, '').replace(/[/.]/g, '-') || 'index',
          fileURLToPath(
            new URL(path.endsWith('.html') ? path : `${path}index.html`, import.meta.url),
          ),
        ]),
      ),
    },
  },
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
