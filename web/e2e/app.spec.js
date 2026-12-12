import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { addFiles, expect, expectAccessible, fixture, fixtureBytes, test } from './fixtures.js';

const card = (/** @type {import('@playwright/test').Page} */ page, index = 0) =>
  page.locator('.card').nth(index);

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('1. the empty page loads with its CSP and has no serious accessibility issues', async ({
  page,
}) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'See what your photos reveal. Remove it.',
  );
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    /default-src 'none'; script-src 'self'/,
  );
  await expect(page.locator('.summary-live')).toBeAttached();
  await expect(page.locator('#app-version')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expectAccessible(page);
});

test('2. gps_full.jpg: Critical → clean → verified → download → the download has no findings', async ({
  page,
  guard,
}) => {
  await addFiles(page, fixture('gps_full.jpg'));
  await expect(card(page).locator('.risk-badge .risk-level')).toHaveText('Critical');
  await expectAccessible(page);

  await card(page).locator('.clean-button').click();
  await expect(card(page).locator('.verify-text')).toHaveText(/Verified clean/);
  await expectAccessible(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    card(page).locator('.download-button').click(),
  ]);
  expect(download.suggestedFilename()).toBe('gps_full_clean.jpg');
  const cleaned = readFileSync(/** @type {string} */ (await download.path()));

  await addFiles(page, { name: 'gps_full_clean.jpg', mimeType: 'image/jpeg', buffer: cleaned });
  await expect(card(page, 1).locator('.message.ok')).toHaveText(/No hidden personal data/);
  await expect(card(page, 1).locator('.finding')).toHaveCount(0);
  guard.expectNoUploads();
});

test('3. the sample button analyses sample.jpg', async ({ page, guard }) => {
  await page.getByRole('button', { name: 'Try a sample photo' }).click();
  await expect(card(page).locator('.card-title')).toHaveText('sample.jpg');
  await expect(card(page).locator('.risk-badge .risk-level')).toHaveText('Critical');
  // The empty-state note makes way for the result.
  await expect(page.locator('.empty-note')).toBeHidden();
  guard.expectNoUploads();
});

test('4. batch: 5 photos → Clean all → ZIP with unique names', async ({ page, guard }) => {
  const jpeg = fixtureBytes('gps_full.jpg');
  await addFiles(page, [
    { name: 'gps_full.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    // Same name twice: the ZIP must not overwrite one with the other.
    { name: 'gps_full.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    ...['with_xmp.jpg', 'text_chunks.png', 'exif.webp'].map((name) => ({
      name,
      mimeType: 'application/octet-stream',
      buffer: fixtureBytes(name),
    })),
  ]);
  await expect(page.locator('.card')).toHaveCount(5);
  await expect(page.locator('.summary-text')).toHaveText(/^5 photos/);

  await page.locator('.clean-all').click();
  await expect(page.locator('.zip-button')).toBeEnabled();
  await expect(page.locator('.verify-text')).toHaveCount(5);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.zip-button').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^exifade_cleaned_\d{4}-\d{2}-\d{2}\.zip$/);
  const zip = await JSZip.loadAsync(readFileSync(/** @type {string} */ (await download.path())));
  const names = Object.keys(zip.files);
  expect(names).toHaveLength(5);
  expect(new Set(names).size).toBe(5);
  expect(names).toContain('gps_full_clean.jpg');
  guard.expectNoUploads();
});

test('5. map: opt-in notice, then the map (tiles answered locally)', async ({ page, guard }) => {
  guard.allowOsmTiles();
  await addFiles(page, fixture('gps_full.jpg'));
  await card(page).locator('.map-button').click();
  const notice = card(page).locator('.map-notice');
  await expect(notice).toContainText('OpenStreetMap');
  // Nothing is loaded before the visitor agrees.
  expect(guard.requests.filter((r) => r.url.includes('openstreetmap'))).toEqual([]);

  await notice.getByRole('button', { name: 'Load map' }).click();
  await expect(card(page).locator('.leaflet-container')).toBeVisible();
  await expect
    .poll(() => guard.requests.filter((r) => r.url.includes('openstreetmap')).length)
    .toBeGreaterThan(0);
  const origin = new URL(page.url()).origin;
  const foreign = guard.requests.filter((r) => new URL(r.url).origin !== origin);
  for (const request of foreign) {
    expect(request.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
    expect(request.method).toBe('GET');
  }
});

test('6. dark mode toggle, kept after a reload, and accessible in dark', async ({ page }) => {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  const toggle = page.locator('#theme-toggle');
  await expect(toggle).toHaveAttribute('aria-label', /Auto/);
  await toggle.click(); // Light
  await toggle.click(); // Dark
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-label', /Colour theme: Dark/);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expectAccessible(page);

  await addFiles(page, fixture('gps_full.jpg'));
  await expect(card(page).locator('.risk-badge .risk-level')).toHaveText('Critical');
  await expectAccessible(page);
  await card(page).locator('.clean-button').click();
  await expect(card(page).locator('.verify-text')).toHaveText(/Verified clean/);
  await expectAccessible(page);
});

test('7. a damaged JPEG is cleaned losslessly and verified', async ({ page }) => {
  await addFiles(page, fixture('truncated.jpg'));
  await card(page).locator('.clean-button').click();
  await expect(card(page).locator('.method')).toHaveText(/Lossless, from a damaged file/);
  await expect(card(page).locator('.verify-text')).toHaveText(/Verified clean/);
});

test('8. no-upload proof: upload, clean, download, sample and ZIP send nothing', async ({
  page,
  guard,
}) => {
  await addFiles(page, [fixture('gps_full.jpg'), fixture('with_iptc.jpg')]);
  await page.getByRole('button', { name: 'Try a sample photo' }).click();
  await expect(page.locator('.card')).toHaveCount(3);
  await page.locator('.clean-all').click();
  await expect(page.locator('.verify-text')).toHaveCount(3);
  await Promise.all([page.waitForEvent('download'), page.locator('.zip-button').click()]);
  await Promise.all([
    page.waitForEvent('download'),
    card(page).locator('.download-button').click(),
  ]);

  guard.expectNoUploads();
  // The only requests are the page's own files: HTML, scripts, styles, fonts, icons, the sample.
  for (const { url } of guard.requests) {
    expect(new URL(url).pathname).toMatch(
      /^\/(|assets\/[\w.-]+\.(js|css|png|svg|woff2)|favicon\.svg|theme-init\.js|sample\.jpg)$/,
    );
  }
});

test('9. file anatomy: in "How it works", on the result card and before/after on the clean result', async ({
  page,
}) => {
  await expect(page.locator('#how-anatomy .anatomy-compare .anatomy')).toHaveCount(2);

  await addFiles(page, fixture('gps_full.jpg'));
  const bar = card(page).locator('.card-aside .anatomy');
  await expect(bar).toBeVisible();
  // The table behind the bar is there for screen readers, with the EXIF block in it.
  await expect(bar.locator('table')).toContainText('EXIF');

  // The tooltip follows keyboard focus.
  await bar.locator('.anatomy-seg').first().focus();
  await expect(bar.locator('.anatomy-tooltip')).toBeVisible();

  await card(page).locator('.clean-button').click();
  await expect(card(page).locator('.verify-text')).toHaveText(/Verified clean/);
  await expect(card(page).locator('.clean-result .anatomy-compare .anatomy')).toHaveCount(2);
});
