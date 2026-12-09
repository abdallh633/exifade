/**
 * Search basics, all generated from site.config.js: the canonical / Open Graph / Twitter
 * tags and the JSON-LD block in <head>, plus robots.txt and sitemap.xml in the build.
 */
import { AUTHOR, PAGES, SITE_DESCRIPTION, SITE_TITLE, SITE_URL, siteUrl } from './site.config.js';

export const OG_IMAGE = 'og-image.png';

/** robots.txt: crawl everything, and here is the sitemap. */
export function buildRobots() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl('sitemap.xml')}\n`;
}

/**
 * sitemap.xml for the given pages.
 * @param {string[]} [pages]  paths relative to SITE_URL
 * @param {Date} [date]  lastmod (the build date)
 */
export function buildSitemap(pages = PAGES, date = new Date()) {
  const lastmod = date.toISOString().slice(0, 10);
  const urls = pages
    .map(
      (path) =>
        `  <url>\n    <loc>${escapeXml(siteUrl(path))}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** schema.org WebApplication data for the home page. */
export function buildJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Exifade',
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    applicationCategory: 'SecurityApplication',
    operatingSystem: 'Any (web browser)',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    isAccessibleForFree: true,
    author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
    license: 'https://opensource.org/licenses/MIT',
    image: siteUrl(OG_IMAGE),
  };
}

/**
 * JSON for inside a <script> element: "<" is escaped, so no value can close the tag.
 * @param {unknown} data
 */
export function scriptSafeJson(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** The <head> tags Vite injects into index.html. */
export function headTags() {
  /** @type {import('vite').HtmlTagDescriptor[]} */
  const meta = [
    ['property', 'og:url', SITE_URL],
    ['property', 'og:title', SITE_TITLE],
    ['property', 'og:description', SITE_DESCRIPTION],
    ['property', 'og:image', siteUrl(OG_IMAGE)],
    ['name', 'twitter:title', SITE_TITLE],
    ['name', 'twitter:description', SITE_DESCRIPTION],
    ['name', 'twitter:image', siteUrl(OG_IMAGE)],
  ].map(([key, name, content]) => ({
    tag: 'meta',
    attrs: { [key]: name, content },
    injectTo: 'head',
  }));
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: SITE_URL }, injectTo: 'head' },
    ...meta,
    {
      // A data block: browsers never execute it, so script-src 'self' doesn't apply.
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      children: scriptSafeJson(buildJsonLd()),
      injectTo: 'head',
    },
  ];
}

/**
 * Vite plugin: head tags on every build (dev too), robots.txt and sitemap.xml in the
 * production build.
 * @param {{ now?: () => Date }} [options]
 * @returns {import('vite').Plugin}
 */
export function seoPlugin({ now = () => new Date() } = {}) {
  return {
    name: 'exifade-seo',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const filled = html
          .replaceAll('%SITE_TITLE%', escapeXml(SITE_TITLE))
          .replaceAll('%SITE_DESCRIPTION%', escapeXml(SITE_DESCRIPTION));
        return { html: filled, tags: headTags() };
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobots() });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemap(PAGES, now()) });
    },
  };
}

/** @param {string} text */
function escapeXml(text) {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
