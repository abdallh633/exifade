/**
 * Smoke test for the deployed site. Uses the same guard as the local e2e tests: any CSP
 * violation, console error or request to another origin fails it.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const ATTEMPTS = 12;
const WAIT_MS = 15_000;

test('live site: CSP, sample → CRITICAL → clean → verified, nothing sent', async ({
  page,
  guard,
}) => {
  // GitHub Pages can take a minute or two to serve a new build: retry until the footer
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

  await expect(page).toHaveTitle(/^MetaScrub/);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    /default-src 'none'; script-src 'self'.*connect-src 'self'/,
  );

  await page.getByRole('button', { name: 'No photo handy? Try a sample' }).click();
  const card = page.locator('.card').first();
  await expect(card.locator('.risk-badge .risk-level')).toHaveText('CRITICAL');
  await card.locator('.clean-button').click();
  await expect(card.locator('.verify-text')).toHaveText(/Verified clean/);
  guard.expectNoUploads();
});
