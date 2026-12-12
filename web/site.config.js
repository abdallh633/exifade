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

/** The date the guides were first published (JSON-LD `datePublished`). */
export const GUIDES_PUBLISHED = '2026-12-09';

/**
 * The guide pages: path (relative to SITE_URL), headline (h1 and JSON-LD), a short name
 * (nav, breadcrumbs, related links), the meta description and when it last changed.
 */
export const GUIDES = [
  {
    path: 'guides/remove-location-from-photos/',
    headline: 'How to remove the location from your photos',
    short: 'Remove location from photos',
    description:
      'Stop your iPhone or Android phone from saving GPS location in new photos, share without location, and remove it from photos you already have.',
    modified: '2026-12-09',
  },
  {
    path: 'guides/what-is-exif-data/',
    headline: 'What is EXIF data? Photo metadata explained',
    short: 'What is EXIF data?',
    description:
      'EXIF, XMP and IPTC explained in plain English: what photo metadata contains, why cameras write it, and what it can reveal about you.',
    modified: '2026-12-09',
  },
  {
    path: 'guides/hidden-thumbnails-in-photos/',
    headline: 'Hidden thumbnails and data after the image',
    short: 'Hidden thumbnails in photos',
    description:
      'A photo file can carry a small preview of the original picture and extra data after the image. How that happens, what it can reveal, and how to remove it.',
    modified: '2026-12-09',
  },
  {
    path: 'guides/check-photo-metadata-before-sharing/',
    headline: 'Check photo metadata before you share',
    short: 'Check metadata before sharing',
    description:
      'A short checklist for sellers, journalists and anyone sending photos to strangers: what to look for in photo metadata and which ways of sharing keep it.',
    modified: '2026-12-09',
  },
];

/**
 * Title and description of every page, by path. `kind` picks the structured data:
 * app → WebApplication, index → CollectionPage, article → Article + BreadcrumbList,
 * 404 → no canonical and noindex.
 * @type {Record<string, {title: string, description: string, kind: 'app'|'index'|'article'|'404', headline?: string, short?: string, modified?: string}>}
 */
export const PAGE_META = {
  '': { title: SITE_TITLE, description: SITE_DESCRIPTION, kind: 'app' },
  'guides/': {
    title: 'Photo privacy guides — Exifade',
    description:
      'Short, practical guides to photo metadata: remove location from photos, what EXIF data is, hidden thumbnails, and what to check before you share.',
    kind: 'index',
    short: 'Guides',
  },
  ...Object.fromEntries(
    GUIDES.map((guide) => [
      guide.path,
      { ...guide, title: `${guide.headline} — Exifade`, kind: /** @type {const} */ ('article') },
    ]),
  ),
  '404.html': {
    title: 'Page not found — Exifade',
    description: 'This page does not exist. Go to the Exifade tool or the photo privacy guides.',
    kind: '404',
  },
};

/** Pages listed in sitemap.xml, as paths relative to SITE_URL ('' is the home page). */
export const PAGES = ['', 'guides/', ...GUIDES.map((guide) => guide.path)];

/** Every HTML entry of the build: the PAGES plus the 404 page (not in the sitemap). */
export const HTML_ENTRIES = [...PAGES, '404.html'];

/**
 * The PAGE_META key for an HTML file path from Vite ('/index.html',
 * '/guides/what-is-exif-data/index.html', '/404.html'), or null for an unknown page.
 * @param {string} htmlPath
 */
export function pageKey(htmlPath) {
  const path = htmlPath
    .split('\\')
    .join('/')
    .replace(/^\//, '')
    .replace(/(^|\/)index\.html$/, '$1');
  return path in PAGE_META ? path : null;
}

/**
 * An absolute URL on the live site.
 * @param {string} [path]  relative to SITE_URL, without a leading slash
 */
export function siteUrl(path = '') {
  return new URL(path, SITE_URL).href;
}
