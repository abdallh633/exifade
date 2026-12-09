/**
 * Where the site lives. The single source of truth for the URL: Vite's base path, the
 * canonical / Open Graph / JSON-LD tags, sitemap.xml, robots.txt, the Playwright configs,
 * the live smoke test, the CI deploy and the redirect site all read it from here.
 * If Cloudflare gives the project a different subdomain, change SITE_URL only.
 */

/** The live site (Cloudflare Pages), with a trailing slash. */
export const SITE_URL = 'https://exifade.pages.dev/';

/** Vite's `base`: the site is served from the root of its domain. */
export const BASE_PATH = '/';

/** The Cloudflare Pages project name (`wrangler pages deploy --project-name`). */
export const PROJECT_NAME = 'exifade';

/** The old GitHub Pages address. It now only serves a redirect to SITE_URL. */
export const OLD_URL = 'https://abdallh633.github.io/metascrub/';

export const REPO_URL = 'https://github.com/abdallh633/exifade';

export const AUTHOR = {
  name: 'Abdellah Mohamed',
  url: 'https://linkedin.com/in/abdellah-mohamed-42a297353',
};

/** Shared by <title>, og:title and twitter:title. */
export const SITE_TITLE =
  'Exifade — Remove EXIF & GPS location data from photos, privately in your browser';

/** Shared by the meta description, og:description, twitter:description and JSON-LD. */
export const SITE_DESCRIPTION =
  'See and remove hidden photo metadata: GPS location, camera serial numbers, names and hidden thumbnails. Free, lossless, and nothing is uploaded.';

/**
 * Pages listed in sitemap.xml, as paths relative to SITE_URL ('' is the home page).
 * Step 12 adds the guide pages here.
 */
export const PAGES = [''];

/**
 * An absolute URL on the live site.
 * @param {string} [path]  relative to SITE_URL, without a leading slash
 */
export function siteUrl(path = '') {
  return new URL(path, SITE_URL).href;
}
