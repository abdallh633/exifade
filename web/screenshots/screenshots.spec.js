/**
 * README screenshots at real size (1280×800 viewport, device scale 1). The map shot is
 * the only one that loads real OpenStreetMap tiles; everything else stays on localhost.
 */
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
const GPS_FULL = fileURLToPath(new URL('../../fixtures/images/gps_full.jpg', import.meta.url));
const shot = (/** @type {string} */ name) => `${OUT}${name}.png`;

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });

/** @param {import('@playwright/test').Page} page */
async function loadGpsFull(page) {
  await page.goto('./');
  await page.locator('#file-input').setInputFiles(GPS_FULL);
  const card = page.locator('.card').first();
  await expect(card.locator('.risk-level')).toHaveText('CRITICAL');
  return card;
}

test('hero, light and dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await page.screenshot({ path: shot('hero-light') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: shot('hero-dark') });
});

test('critical result with findings open, and the hidden thumbnail', async ({ page }) => {
  const card = await loadGpsFull(page);
  const toggles = card.locator('.finding-toggle');
  for (const i of [0, 1, 2]) await toggles.nth(i).click();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot('result-critical') });

  for (const i of [0, 1, 2]) await toggles.nth(i).click();
  await card.locator('.thumb-button').click();
  const preview = card.locator('.thumbnail-preview img');
  await expect(preview).toBeVisible();
  await preview.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: shot('hidden-thumbnail') });
});

test('cleaned and verified', async ({ page }) => {
  const card = await loadGpsFull(page);
  await card.locator('.clean-button').click();
  await expect(card.locator('.verify-text')).toHaveText(/Verified clean/);
  await card.locator('.clean-result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot('cleaned-verified') });
});

test('map (real OpenStreetMap tiles, after opting in)', async ({ page }) => {
  const card = await loadGpsFull(page);
  await card.locator('.map-button').click();
  await card.getByRole('button', { name: 'Load map' }).click();
  const map = card.locator('.leaflet-container');
  await expect(map).toBeVisible();
  await page.waitForLoadState('networkidle');
  await map.scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot('map') });
});

test('mobile', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await loadGpsFull(page);
  await page.screenshot({ path: shot('mobile') });
  await context.close();
});

test('network: every request during upload, clean and download', async ({ page, baseURL }) => {
  /** @type {{ method: string, url: string, type: string, sent: number }[]} */
  const requests = [];
  page.on('request', (r) => {
    if (r.url().startsWith('data:') || r.url().startsWith('blob:')) return;
    requests.push({
      method: r.method(),
      url: r.url(),
      type: r.resourceType(),
      sent: r.postDataBuffer()?.length ?? 0,
    });
  });
  const card = await loadGpsFull(page);
  const pageLoad = requests.length;
  await card.locator('.clean-button').click();
  await expect(card.locator('.verify-text')).toHaveText(/Verified clean/);
  await Promise.all([page.waitForEvent('download'), card.locator('.download-button').click()]);
  const during = requests.slice(pageLoad);
  const origin = new URL(/** @type {string} */ (baseURL)).origin;
  const external = requests.filter((r) => new URL(r.url).origin !== origin);

  // Playwright can't photograph DevTools, so this renders the recorded request log instead.
  const report = await page.context().newPage();
  await report.setViewportSize({ width: 1280, height: 800 });
  await report.setContent(`<!doctype html><meta charset="utf-8">
    <body style="font:15px system-ui;margin:32px;color:#1a1f24">
    <h1 style="font-size:22px;margin:0 0 4px">Network log: drop gps_full.jpg, clean, download</h1>
    <p style="margin:0 0 16px;color:#57606a">Recorded with Playwright on the production build (CSP on).</p>
    <p style="font-size:18px"><b>${during.length}</b> requests while reading, cleaning and downloading ·
      <b>${external.length}</b> to other websites ·
      <b>${requests.reduce((n, r) => n + r.sent, 0)}</b> bytes sent</p>
    <table style="border-collapse:collapse;width:100%;font:13px ui-monospace,Consolas,monospace">
      <tr style="text-align:left;border-bottom:2px solid #d0d7de"><th>#</th><th>Method</th><th>Type</th><th>URL (whole page load)</th><th>Bytes sent</th></tr>
      ${requests
        .map(
          (r, i) =>
            `<tr style="border-bottom:1px solid #eaeef2"><td>${i + 1}</td><td>${r.method}</td><td>${r.type}</td><td>${r.url.replace(origin, '')}</td><td>${r.sent}</td></tr>`,
        )
        .join('')}
    </table></body>`);
  await report.screenshot({ path: shot('network-empty') });
  expect(external).toEqual([]);
  expect(during).toEqual([]);
});

test('og-image 1200×630', async ({ browser, baseURL }) => {
  // A 1600×840 page drawn at 0.75 scale: the headline and the result both fit in 1200×630.
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1600, height: 840 },
    deviceScaleFactor: 0.75,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await loadGpsFull(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('og-image') });
  copyFileSync(shot('og-image'), fileURLToPath(new URL('../public/og-image.png', import.meta.url)));
  await context.close();
});
