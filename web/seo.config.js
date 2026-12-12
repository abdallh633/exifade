/**
 * Search basics, all generated from site.config.js: the canonical / Open Graph / Twitter
 * tags and the JSON-LD block in <head>, plus robots.txt and sitemap.xml in the build.
 */
import { breadcrumbItems } from './layout.config.js';
import {
  AUTHOR,
  GUIDES_PUBLISHED,
  PAGES,
  PAGE_META,
  SITE_DESCRIPTION,
  SITE_URL,
  pageKey,
  siteUrl,
} from './site.config.js';

export const OG_IMAGE = 'og-image.png';
export const OG_IMAGE_ALT =
  'Exifade: a photo file drawn as a bar of its parts, with the location, serial number and hidden thumbnail marked for removal';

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

const author = () => ({ '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url });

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
    author: author(),
    license: 'https://opensource.org/licenses/MIT',
    image: siteUrl(OG_IMAGE),
  };
}

/**
 * The structured data of one page: WebApplication (home), CollectionPage (guides index)
 * or Article (a guide), each non-home page with a BreadcrumbList. None for the 404 page.
 * @param {string} key  PAGE_META key
 * @returns {object[]}
 */
export function pageJsonLd(key) {
  const meta = PAGE_META[key];
  if (!meta || meta.kind === '404') return [];
  if (meta.kind === 'app') return [buildJsonLd()];
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems(key).map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: siteUrl(item.path),
    })),
  };
  if (meta.kind === 'index') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: meta.title,
        description: meta.description,
        url: siteUrl(key),
      },
      breadcrumbs,
    ];
  }
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: meta.headline,
      description: meta.description,
      url: siteUrl(key),
      mainEntityOfPage: siteUrl(key),
      datePublished: GUIDES_PUBLISHED,
      dateModified: meta.modified ?? GUIDES_PUBLISHED,
      author: author(),
      publisher: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
      image: siteUrl(OG_IMAGE),
      inLanguage: 'en',
    },
    breadcrumbs,
  ];
}

/**
 * JSON for inside a <script> element: "<" is escaped, so no value can close the tag.
 * @param {unknown} data
 */
export function scriptSafeJson(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/**
 * The <head> tags Vite injects into one page: canonical, Open Graph, Twitter and JSON-LD
 * for indexed pages; only `noindex` for the 404 page (it has no address of its own).
 * @param {string} [key]  PAGE_META key ('' is the home page)
 */
export function headTags(key = '') {
  const meta = PAGE_META[key];
  if (!meta) throw new Error(`seo: no PAGE_META entry for "${key}"`);
  if (meta.kind === '404') {
    return [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' }];
  }
  const url = siteUrl(key);
  /** @type {import('vite').HtmlTagDescriptor[]} */
  const tags = [
    ['property', 'og:type', meta.kind === 'article' ? 'article' : 'website'],
    ['property', 'og:url', url],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description],
    ['property', 'og:image', siteUrl(OG_IMAGE)],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', OG_IMAGE_ALT],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', meta.title],
    ['name', 'twitter:description', meta.description],
    ['name', 'twitter:image', siteUrl(OG_IMAGE)],
  ].map(([attr, name, content]) => ({
    tag: 'meta',
    attrs: { [attr]: name, content },
    injectTo: 'head',
  }));
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: url }, injectTo: 'head' },
    ...tags,
    // Data blocks: browsers never execute them, so script-src 'self' doesn't apply.
    ...pageJsonLd(key).map((data) => ({
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      children: scriptSafeJson(data),
      injectTo: /** @type {const} */ ('head'),
    })),
  ];
}

/**
 * Vite plugin: per-page title, description and head tags on every build (dev too), robots.txt and sitemap.xml in the
 * production build.
 * @param {{ now?: () => Date }} [options]
 * @returns {import('vite').Plugin}
 */
export function seoPlugin({ now = () => new Date() } = {}) {
  return {
    name: 'exifade-seo',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const key = pageKey(ctx.path);
        if (key === null) throw new Error(`seo: ${ctx.path} is not in PAGE_META (site.config.js)`);
        const meta = PAGE_META[key];
        const filled = html
          .replaceAll('%PAGE_TITLE%', escapeXml(meta.title))
          .replaceAll('%PAGE_DESCRIPTION%', escapeXml(meta.description));
        return { html: filled, tags: headTags(key) };
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobots() });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemap(PAGES, now()) });
    },
  };
}

/** @param {string} text */
export function escapeXml(text) {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
