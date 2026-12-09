import { defineConfig, devices } from '@playwright/test';
import { SITE_URL } from './site.config.js';

// `npm run e2e:live`: the smoke test against the deployed site (BASE_URL), run by the
// `smoke` CI job after each deploy. Not part of `npm run e2e`, and no local server.
const BASE_URL = process.env.BASE_URL || SITE_URL;

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'live.spec.js',
  retries: 0,
  timeout: 5 * 60_000, // the first navigation may wait for the CDN to serve the new build
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`,
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
