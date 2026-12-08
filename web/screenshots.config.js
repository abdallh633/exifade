// `npm run screenshots`: regenerates docs/screenshots/*.png (and public/og-image.png) from
// the production build. Not part of CI. Same server setup as playwright.config.js.
import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

export default defineConfig({
  ...base,
  testDir: 'screenshots',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
});
