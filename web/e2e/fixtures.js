/**
 * Shared test setup. Every test gets a `guard` that fails it on:
 * - any Content Security Policy violation,
 * - any console error or uncaught page error,
 * - any request to a host other than the preview server (the map test may allow the
 *   OpenStreetMap tile server; those requests are answered locally, never sent).
 * It also records every request, so tests can prove that nothing is uploaded.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect } from '@playwright/test';

export { expect };

export const FIXTURES = fileURLToPath(new URL('../../fixtures/images/', import.meta.url));

/** @param {string} name */
export const fixture = (name) => `${FIXTURES}${name}`;

/** @param {string} name */
export const fixtureBytes = (name) => readFileSync(fixture(name));

// A 1×1 transparent PNG, the answer to every map tile request.
const BLANK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
export const OSM_TILES = 'https://tile.openstreetmap.org/';

export const test = base.extend({
  guard: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(/** @type {string} */ (baseURL)).origin;
      /** @type {string[]} */
      const problems = [];
      /** @type {{ url: string, method: string, body: number }[]} */
      const requests = [];
      const state = { allowOsm: false };

      // CSP violations are DOM events: report them to the test through a binding.
      await page.exposeBinding('__reportCspViolation', (_source, text) => {
        problems.push(`CSP violation: ${text}`);
      });
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          // @ts-ignore: added by exposeBinding above
          window.__reportCspViolation(
            `${event.violatedDirective} blocked ${event.blockedURI || event.sample}`,
          );
        });
      });
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
      page.on('request', (request) => {
        const url = request.url();
        if (url.startsWith('blob:') || url.startsWith('data:')) return;
        requests.push({
          url,
          method: request.method(),
          body: request.postDataBuffer()?.length ?? 0,
        });
        const isOsm = url.startsWith(OSM_TILES);
        if (new URL(url).origin !== origin && !(isOsm && state.allowOsm)) {
          problems.push(`request to another host: ${url}`);
        }
      });
      // Nothing may leave the machine, so tiles are answered here, even when allowed.
      await page.route(`${OSM_TILES}**`, (route) =>
        route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }),
      );

      await use({
        requests,
        allowOsmTiles() {
          state.allowOsm = true;
        },
        /** Every request so far went to the preview server, as a GET without a body. */
        expectNoUploads() {
          const bad = requests.filter(
            (r) => new URL(r.url).origin !== origin || r.method !== 'GET' || r.body > 0,
          );
          expect(bad, 'requests that could carry data away').toEqual([]);
        },
      });

      expect(problems, 'CSP violations, console errors or foreign requests').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * axe-core on the current page: no serious or critical issues.
 * @param {import('@playwright/test').Page} page
 */
export async function expectAccessible(page) {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious).toEqual([]);
}

/**
 * Give files to the drop zone's file input.
 * @param {import('@playwright/test').Page} page
 * @param {Parameters<import('@playwright/test').Locator['setInputFiles']>[0]} files
 */
export async function addFiles(page, files) {
  await page.locator('#file-input').setInputFiles(files);
}
