/**
 * Smoke test for the deployed site. Uses the same guard as the local e2e tests: any CSP
 * violation, console error or request to another origin fails it.
 */
import { readFileSync } from 'node:fs';
import { ASSET_HEADERS, SECURITY_HEADERS } from '../csp.config.js';
import { expect, test } from './fixtures.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const ATTEMPTS = 12;
const WAIT_MS = 15_000;

test('live site: CSP, sample → Critical → clean → verified, nothing sent', async ({
  page,
  guard,
}) => {
  // The CDN can take a minute or two to serve a new build: retry until the footer
  // shows this commit's version.
  let served = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const response = await page.goto(`./?v=${Date.now()}`).catch(() => null);
    if (response?.ok()) {
      served = (await page.locator('#app-version').textContent()) ?? '';
      if (served === `v${version}`) break;
    }
    if (attempt < ATTEMPTS) await page.waitForTimeout(WAIT_MS);
  }
  expect(served, 'the deployed footer version').toBe(`v${version}`);

  await expect(page).toHaveTitle(/^Exifade/);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    /default-src 'none'; script-src 'self'.*connect-src 'self'/,
  );

  await page.getByRole('button', { name: 'Try a sample photo' }).click();
  const card = page.locator('.card').first();
  await expect(card.locator('.risk-badge .risk-level')).toHaveText('Critical');
  await card.locator('.clean-button').click();
  await expect(card.locator('.verify-text')).toHaveText(/Verified clean/);
  guard.expectNoUploads();
});

test('live site: security headers on pages, immutable cache on assets', async ({ request }) => {
  const page = await request.get(`./?v=${Date.now()}`);
  expect(page.ok()).toBe(true);
  const headers = page.headers();
  // Exactly the headers from csp.config.js, the same source as dist/_headers.
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(headers[name.toLowerCase()], name).toBe(value);
  }
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");

  const html = await page.text();
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  expect(asset, 'a hashed script in index.html').toBeTruthy();
  const assetResponse = await request.get(`.${asset}`);
  expect(assetResponse.ok()).toBe(true);
  const assetHeaders = assetResponse.headers();
  expect(assetHeaders['cache-control']).toBe(ASSET_HEADERS['Cache-Control']);
  expect(assetHeaders['x-content-type-options']).toBe('nosniff');
});

test('live site: guides answer 200, an unknown path answers 404 with the 404 page', async ({
  request,
}) => {
  for (const path of ['guides/', 'guides/what-is-exif-data/']) {
    const response = await request.get(`./${path}?v=${Date.now()}`);
    expect(response.status(), path).toBe(200);
  }
  const missing = await request.get(`./no-such-page-${Date.now()}`);
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("This page doesn't exist");
});
