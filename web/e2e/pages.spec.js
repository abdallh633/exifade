/**
 * The guide pages and the 404 page: they load under the same CSP, have no serious
 * accessibility issues in light and dark, and lead to the tool.
 */
import { GUIDES } from '../site.config.js';
import { expect, expectAccessible, test } from './fixtures.js';

const PAGES = ['guides/', ...GUIDES.map((g) => g.path)];

/** Switch the colour theme the way a visitor would: the toggle, until it says Dark. */
async function chooseDark(/** @type {import('@playwright/test').Page} */ page) {
  const toggle = page.locator('#theme-toggle');
  for (let i = 0; i < 3; i += 1) {
    if ((await page.locator('html').getAttribute('data-theme-mode')) === 'dark') break;
    await toggle.click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
}

for (const path of PAGES) {
  test(`${path}: loads with its CSP, one h1, accessible in light and dark`, async ({ page }) => {
    const response = await page.goto(`./${path}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      /default-src 'none'; script-src 'self'/,
    );
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.topbar')).toBeVisible();
    await expect(page.locator('#app-version')).toHaveText(/^v\d+\.\d+\.\d+$/);
    await expectAccessible(page);
    await chooseDark(page);
    await expectAccessible(page);
  });

  test(`${path}: no sideways scrolling on desktop and phone widths`, async ({ page }) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`./${path}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${width}px wide`).toBe(0);
    }
  });
}

test('home and 404: no sideways scrolling on desktop and phone widths', async ({ page }) => {
  for (const path of ['', '404.html']) {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`./${path}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `/${path} at ${width}px`).toBe(0);
    }
  }
});

test('breadcrumbs line up with the heading', async ({ page }) => {
  await page.goto('./guides/what-is-exif-data/');
  const crumb = await page.locator('.breadcrumbs li').first().boundingBox();
  const heading = await page.locator('h1').boundingBox();
  expect(Math.abs((crumb?.x ?? 0) - (heading?.x ?? 0))).toBeLessThan(2);
});

for (const guide of GUIDES) {
  test(`${guide.path}: the call to action opens the tool`, async ({ page, guard }) => {
    await page.goto(`./${guide.path}`);
    await page
      .locator('.cta')
      .getByRole('link', { name: /Open Exifade/ })
      .click();
    await expect(page).toHaveURL(/\/#tool$/);
    await expect(page.locator('#file-input')).toBeAttached();
    await expect(page.getByRole('button', { name: 'Try a sample photo' })).toBeVisible();
    guard.expectNoUploads();
  });
}

test('the example anatomy bars render on a guide page', async ({ page }) => {
  await page.goto('./guides/what-is-exif-data/');
  await expect(page.locator('[data-example-anatomy] .anatomy-compare')).toBeVisible();
  await expect(page.locator('[data-example-anatomy] .anatomy')).toHaveCount(2);
});

test('the nav links to the guides', async ({ page }) => {
  await page.goto('./');
  await page.locator('.topbar').getByRole('link', { name: 'Guides' }).click();
  await expect(page).toHaveURL(/\/guides\/$/);
  await expect(page.locator('.guide-list li')).toHaveCount(GUIDES.length);
});

test('an unknown path answers 404', async ({ request }) => {
  // `vite preview` sends an empty 404; Cloudflare Pages sends 404.html (live.spec.js).
  const response = await request.get('./this-page-does-not-exist');
  expect(response.status()).toBe(404);
});

test('the 404 page: noindex, links home and to the guides, accessible', async ({ page }) => {
  await page.goto('./404.html');
  await expect(page.locator('h1')).toHaveText(/doesn't exist/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('main a[href="/"]').first()).toBeVisible();
  await expect(page.locator('main a[href="/guides/"]').first()).toBeVisible();
  await expectAccessible(page);
  await chooseDark(page);
  await expectAccessible(page);
});
