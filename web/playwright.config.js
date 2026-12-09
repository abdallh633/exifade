import { defineConfig, devices } from '@playwright/test';
import { BASE_PATH } from './site.config.js';

// The tests run against the production build (with its CSP), served by `vite preview`.
const PORT = 4174;

export default defineConfig({
  testDir: 'e2e',
  // The live smoke test has its own config (playwright.live.config.js).
  testIgnore: 'live.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    // No fade-ins: axe would measure contrast halfway through an animation.
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
