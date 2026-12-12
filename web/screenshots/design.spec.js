/**
 * Full-page design screenshots for docs/design/ (before/after comparisons in DESIGN.md).
 * `DESIGN_PHASE=before|after` picks the folder (default: after). Same production build
 * and local-only setup as the README screenshots; no map tiles are loaded here.
 */
import { mkdirSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const PHASE = process.env.DESIGN_PHASE === 'before' ? 'before' : 'after';
const OUT = fileURLToPath(new URL(`../../docs/design/${PHASE}/`, import.meta.url));
mkdirSync(OUT, { recursive: true });
const GPS_FULL = fileURLToPath(new URL('../../fixtures/images/gps_full.jpg', import.meta.url));
const shot = (/** @type {string} */ name) => ({ path: `${OUT}${name}.png`, fullPage: true });

/** A full-page shot from the top, so a sticky top bar sits where it belongs. */
async function snap(
  /** @type {import('@playwright/test').Page} */ page,
  /** @type {string} */ name,
) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot(shot(name));
}

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });

/** @param {import('@playwright/test').Page} page */
async function load(page) {
  await page.goto('./');
  await page.locator('#file-input').setInputFiles(GPS_FULL);
  await expect(page.locator('.card').first()).toBeVisible();
  // Old and new designs name the level element differently; wait for any text in it.
  await expect(page.locator('.card').first()).toContainText(/critical/i);
}

/** @param {import('@playwright/test').Page} page */
async function clean(page) {
  await page.locator('.clean-button').first().click();
  await expect(page.locator('.card').first()).toContainText(/Verified clean/);
}

for (const scheme of /** @type {const} */ (['light', 'dark'])) {
  test(`${scheme}: empty, results, cleaned`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await snap(page, `${scheme}-empty`);
    await load(page);
    await snap(page, `${scheme}-results`);
    await clean(page);
    await snap(page, `${scheme}-cleaned`);
  });
}

test('mobile: empty and results', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  await page.goto('./');
  await snap(page, 'mobile-empty');
  await load(page);
  await snap(page, 'mobile-results');
  await context.close();
});

test('guide page, light and dark (new in the redesign)', async ({ page }) => {
  test.skip(PHASE === 'before', 'There were no guide pages before.');
  for (const scheme of /** @type {const} */ (['light', 'dark'])) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('./guides/what-is-exif-data/');
    await expect(page.locator('h1')).toBeVisible();
    await snap(page, `${scheme}-guide`);
  }
});
