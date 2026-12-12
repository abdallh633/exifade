/**
 * The built site, page by page: a real production build into a temporary folder, then
 * checks of every HTML page (title, description, canonical, structured data, links), the
 * sitemap, and the size budgets (main JS ≤ 70 KB gzip, fonts ≤ 120 KB).
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GUIDES, HTML_ENTRIES, PAGES, PAGE_META, siteUrl } from '../site.config.js';

const ROOT = path.resolve(import.meta.dirname, '..');
let out = '';

beforeAll(async () => {
  out = mkdtempSync(path.join(tmpdir(), 'exifade-build-'));
  await build({ root: ROOT, logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
}, 120_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

/** @param {string} entry  an HTML_ENTRIES path */
const fileOf = (entry) => path.join(out, entry.endsWith('.html') ? entry : `${entry}index.html`);
const html = (/** @type {string} */ entry) => readFileSync(fileOf(entry), 'utf8');
const all = (/** @type {string} */ text, /** @type {RegExp} */ re) => [...text.matchAll(re)];
const decode = (/** @type {string} */ s) =>
  s.replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');

/** @param {string} page */
function jsonLd(page) {
  return all(page, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((m) =>
    JSON.parse(m[1]),
  );
}

describe('every built page', () => {
  it('exists, with exactly one title and description, unique across the site', () => {
    const titles = new Set();
    const descriptions = new Set();
    for (const entry of HTML_ENTRIES) {
      const page = html(entry);
      const title = all(page, /<title>([^<]*)<\/title>/g);
      const description = all(page, /<meta name="description" content="([^"]*)"/g);
      expect(title, entry).toHaveLength(1);
      expect(description, entry).toHaveLength(1);
      expect(decode(title[0][1])).toBe(PAGE_META[entry].title);
      expect(decode(description[0][1])).toBe(PAGE_META[entry].description);
      titles.add(title[0][1]);
      descriptions.add(description[0][1]);
      expect(page).not.toMatch(/%PAGE_|\{\{|<!--layout:/);
    }
    expect(titles.size).toBe(HTML_ENTRIES.length);
    expect(descriptions.size).toBe(HTML_ENTRIES.length);
  });

  it('has its own canonical (never two), og:url and og:title; the 404 page has none', () => {
    for (const entry of PAGES) {
      const page = html(entry);
      const canonical = all(page, /<link rel="canonical" href="([^"]*)"/g);
      expect(canonical, entry).toHaveLength(1);
      expect(canonical[0][1]).toBe(siteUrl(entry));
      expect(page).toContain(`<meta property="og:url" content="${siteUrl(entry)}"`);
      expect(page).not.toContain('noindex');
    }
    const notFound = html('404.html');
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain('<meta name="robots" content="noindex"');
    expect(jsonLd(notFound)).toEqual([]);
  });

  it('has the CSP meta tag first, the shared top bar with Guides, and the footer', () => {
    for (const entry of HTML_ENTRIES) {
      const page = html(entry);
      const head = page.slice(page.indexOf('<head>'), page.indexOf('</head>'));
      expect(head.indexOf('Content-Security-Policy')).toBeGreaterThan(0);
      expect(head.indexOf('Content-Security-Policy')).toBeLessThan(head.indexOf('<title>'));
      expect(page).toContain('<nav class="topbar-nav" aria-label="Main">');
      expect(page).toMatch(/<a href="\/guides\/"[^>]*>Guides<\/a>/);
      expect(page).toContain('<footer class="site-footer">');
      expect(page).toMatch(/<span id="app-version">v\d+\.\d+\.\d+<\/span>/);
      // The main font is preloaded from our own assets.
      expect(page).toMatch(
        /<link rel="preload" href="\/assets\/inter-latin-wght-normal-[\w-]+\.woff2" as="font" type="font\/woff2" crossorigin/,
      );
      // No external scripts, styles or fonts.
      expect(page).not.toMatch(/<(script|link)[^>]+(src|href)="https?:\/\/(?!exifade\.pages\.dev)/);
    }
  });

  it('home → WebApplication; guides index → CollectionPage; guides → Article + BreadcrumbList', () => {
    expect(jsonLd(html('')).map((d) => d['@type'])).toEqual(['WebApplication']);
    expect(jsonLd(html('guides/')).map((d) => d['@type'])).toEqual([
      'CollectionPage',
      'BreadcrumbList',
    ]);
    for (const guide of GUIDES) {
      const [article, crumbs] = jsonLd(html(guide.path));
      expect(article['@type']).toBe('Article');
      expect(article.headline).toBe(guide.headline);
      expect(article.author.name).toBe('Abdellah Mohamed');
      expect(article.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(article.dateModified).toBe(guide.modified);
      expect(article.mainEntityOfPage).toBe(siteUrl(guide.path));
      expect(crumbs['@type']).toBe('BreadcrumbList');
      expect(crumbs.itemListElement.map((i) => i.item)).toEqual([
        siteUrl(''),
        siteUrl('guides/'),
        siteUrl(guide.path),
      ]);
    }
  });

  it('guides: breadcrumbs, one h1, a call to action to the tool, related guides, 600–900 words', () => {
    for (const guide of GUIDES) {
      const page = html(guide.path);
      expect(page).toContain('<nav class="breadcrumbs" aria-label="Breadcrumb">');
      expect(all(page, /<h1[ >]/g)).toHaveLength(1);
      expect(page).toMatch(/<a class="button button-primary" href="\/#tool">Open Exifade/);
      const start = page.indexOf('class="related"');
      const related = page.slice(start, page.indexOf('</aside>', start));
      for (const other of GUIDES.filter((g) => g !== guide)) {
        expect(related).toContain(`href="/${other.path}"`);
      }
      expect(related).not.toContain(`href="/${guide.path}"`);
      const article = page.slice(
        page.indexOf('<header class="guide-header">'),
        page.indexOf('<aside class="cta"'),
      );
      const words = article
        .replace(/<[^>]+>/g, ' ')
        .split(/\s+/)
        .filter((w) => /[a-z]/i.test(w)).length;
      expect(words, guide.path).toBeGreaterThanOrEqual(600);
      expect(words, guide.path).toBeLessThanOrEqual(900);
    }
  });

  it('every internal link points to a page that exists', () => {
    const known = new Set(PAGES.map((p) => `/${p}`));
    for (const entry of HTML_ENTRIES) {
      for (const [, href] of all(html(entry), /<a [^>]*href="(\/[^"#]*)(#[^"]*)?"/g)) {
        expect(known.has(href), `${entry} links to ${href}`).toBe(true);
      }
    }
  });
});

describe('sitemap and robots', () => {
  it('the sitemap lists every page and not the 404', () => {
    const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
    const locs = all(sitemap, /<loc>([^<]*)<\/loc>/g).map((m) => m[1]);
    expect(locs).toEqual(PAGES.map((p) => siteUrl(p)));
    expect(sitemap).not.toContain('404');
  });
});

describe('budgets', () => {
  const assets = () => readdirSync(path.join(out, 'assets'));

  it('the home page JavaScript is at most 70 KB gzip', () => {
    const page = html('');
    const scripts = [
      ...all(page, /<script type="module" crossorigin src="\/(assets\/[^"]+)"/g),
      ...all(page, /<link rel="modulepreload" crossorigin href="\/(assets\/[^"]+)"/g),
    ].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    const gzip = scripts.reduce(
      (sum, file) => sum + gzipSync(readFileSync(path.join(out, file))).length,
      0,
    );
    expect(gzip).toBeLessThanOrEqual(70 * 1024);
  });

  it('two font files, at most 120 KB together', () => {
    const fonts = assets().filter((f) => f.endsWith('.woff2'));
    expect(fonts).toHaveLength(2);
    const bytes = fonts.reduce((n, f) => n + statSync(path.join(out, 'assets', f)).size, 0);
    expect(bytes).toBeLessThanOrEqual(120 * 1024);
  });
});
