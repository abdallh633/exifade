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
  await expect(card.locator('.risk-level')).toHaveText('Critical');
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
  await card.evaluate((node) => node.scrollIntoView({ block: 'start' }));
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
  await card.locator('.clean-result').evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: shot('cleaned-verified') });
});

test('map (real OpenStreetMap tiles, after opting in)', async ({ page }) => {
  const card = await loadGpsFull(page);
  await card.locator('.map-button').click();
  await card.getByRole('button', { name: 'Load map' }).click();
  const map = card.locator('.leaflet-container');
  await expect(map).toBeVisible();
  await page.waitForLoadState('networkidle');
  await map.evaluate((node) => node.scrollIntoView({ block: 'start' }));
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
  // Drawn from the real page, so it uses the site's fonts, colours and anatomy bar: the
  // wordmark, the headline and the example before/after bars from "How it works".
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto('./');
  await expect(page.locator('#how-anatomy .anatomy-compare')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const wordmark = /** @type {HTMLElement} */ (document.querySelector('.wordmark')).cloneNode(
      true,
    );
    const bars = /** @type {HTMLElement} */ (
      document.querySelector('#how-anatomy .anatomy-compare')
    ).cloneNode(true);
    const frame = document.createElement('div');
    const title = document.createElement('p');
    title.textContent = 'See what your photos reveal. Remove it.';
    const line = document.createElement('p');
    line.textContent =
      'GPS location, camera serial number, names, hidden thumbnails. Found and removed in your browser, without uploading and without touching the image.';
    // CSSOM styles: the page's CSP allows them (no style attributes in markup).
    Object.assign(frame.style, {
      width: '1200px',
      height: '630px',
      boxSizing: 'border-box',
      padding: '64px 80px',
      display: 'flex',
      flexDirection: 'column',
      gap: '28px',
      background: 'var(--bg)',
    });
    Object.assign(/** @type {HTMLElement} */ (wordmark).style, { fontSize: '30px', gap: '12px' });
    wordmark.querySelector('svg')?.setAttribute('width', '36');
    wordmark.querySelector('svg')?.setAttribute('height', '36');
    Object.assign(title.style, {
      margin: '12px 0 0',
      font: '700 60px/1.08 var(--font)',
      letterSpacing: '-0.025em',
      color: 'var(--fg)',
      maxWidth: '980px',
    });
    Object.assign(line.style, {
      margin: '0',
      font: '400 24px/1.45 var(--font)',
      color: 'var(--fg-2)',
      maxWidth: '980px',
    });
    // Zoomed so the bars read at thumbnail size; 1040px wide once zoomed.
    Object.assign(/** @type {HTMLElement} */ (bars).style, {
      marginTop: 'auto',
      zoom: '1.6',
      width: '650px',
    });
    frame.append(wordmark, title, line, bars);
    document.body.replaceChildren(frame);
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: shot('og-image') });
  copyFileSync(shot('og-image'), fileURLToPath(new URL('../public/og-image.png', import.meta.url)));
  await context.close();
});
