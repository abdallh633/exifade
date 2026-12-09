import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ASSET_HEADERS,
  CSP,
  CSP_DIRECTIVES,
  CSP_HEADER,
  HEADERS_LIMITS,
  SECURITY_HEADERS,
  buildHeadersFile,
} from '../csp.config.js';
import { buildJsonLd, buildRobots, buildSitemap, headTags, scriptSafeJson } from '../seo.config.js';
import { buildRedirectPage, buildRedirectSite } from '../redirect.config.js';
import { BASE_PATH, OLD_URL, PAGES, SITE_URL, siteUrl } from '../site.config.js';

/** Parse a `_headers` file into { pattern: { name: value } }. */
function parseHeaders(text) {
  const rules = {};
  let current = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (/^\S/.test(line)) {
      current = rules[line] = {};
    } else {
      const at = line.indexOf(':');
      current[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return rules;
}

describe('site.config.js', () => {
  it('serves from the domain root over https', () => {
    expect(BASE_PATH).toBe('/');
    expect(SITE_URL).toMatch(/^https:\/\/[^/]+\/$/);
    expect(OLD_URL).toBe('https://abdallh633.github.io/metascrub/');
    expect(siteUrl('sitemap.xml')).toBe(`${SITE_URL}sitemap.xml`);
    expect(PAGES).toContain('');
  });
});

describe('_headers', () => {
  const rules = parseHeaders(buildHeadersFile());

  it('has the security headers on every page and the cache rule on assets', () => {
    expect(Object.keys(rules)).toEqual(['/*', '/assets/*']);
    expect(rules['/*']).toEqual(SECURITY_HEADERS);
    expect(rules['/assets/*']).toEqual({
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    expect(ASSET_HEADERS).toEqual(rules['/assets/*']);
  });

  it('sends every CSP directive from csp.config.js plus frame-ancestors', () => {
    const sent = rules['/*']['Content-Security-Policy'].split(';').map((d) => d.trim());
    for (const directive of CSP_DIRECTIVES) expect(sent).toContain(directive);
    expect(sent).toContain("frame-ancestors 'none'");
    expect(sent).toHaveLength(CSP_DIRECTIVES.length + 1);
    // The meta tag allows exactly the same (frame-ancestors is ignored in <meta>).
    expect(CSP_HEADER).toBe(`${CSP}; frame-ancestors 'none'`);
  });

  it('sends each expected header with the expected value', () => {
    const page = rules['/*'];
    expect(page['X-Content-Type-Options']).toBe('nosniff');
    expect(page['X-Frame-Options']).toBe('DENY');
    expect(page['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(page['Permissions-Policy']).toBe(
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    );
    expect(page['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(page['Cross-Origin-Resource-Policy']).toBe('same-origin');
    // Turns off Cloudflare's Network Error Logging (reports to another host).
    expect(JSON.parse(page.NEL)).toEqual({ max_age: 0 });
  });

  it('leaves out headers that would break the site or duplicate the platform', () => {
    const names = Object.keys(rules['/*']).map((n) => n.toLowerCase());
    // OSM tiles send no CORP header: require-corp would break the map.
    expect(names).not.toContain('cross-origin-embedder-policy');
    // .dev is an HSTS-preloaded top-level domain.
    expect(names).not.toContain('strict-transport-security');
    // OSM needs the origin as referrer.
    expect(rules['/*']['Referrer-Policy']).not.toBe('no-referrer');
  });

  it('fails instead of writing a file Cloudflare would cut', () => {
    expect(() =>
      buildHeadersFile({ '/*': { 'X-Long': 'a'.repeat(HEADERS_LIMITS.maxLineLength) } }),
    ).toThrow(/characters/);
    const many = Object.fromEntries(
      Array.from({ length: HEADERS_LIMITS.maxRules + 1 }, (_, i) => [`/p${i}`, { 'X-A': 'b' }]),
    );
    expect(() => buildHeadersFile(many)).toThrow(/rules/);
    for (const line of buildHeadersFile().split('\n')) {
      expect(line.length).toBeLessThanOrEqual(HEADERS_LIMITS.maxLineLength);
    }
  });
});

describe('robots.txt and sitemap.xml', () => {
  it('robots allows everything and points to the sitemap', () => {
    expect(buildRobots()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
  });

  it('sitemap lists every page with the build date', () => {
    const xml = buildSitemap(['', 'guides/a/'], new Date('2026-01-02T10:00:00Z'));
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml).toContain(`<loc>${SITE_URL}</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}guides/a/</loc>`);
    expect(xml.match(/<lastmod>2026-01-02<\/lastmod>/g)).toHaveLength(2);
  });

  it('the default sitemap covers PAGES', () => {
    expect(buildSitemap().match(/<url>/g)).toHaveLength(PAGES.length);
  });
});

describe('head tags and JSON-LD', () => {
  it('describes a free WebApplication', () => {
    const data = buildJsonLd();
    expect(data).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Exifade',
      url: SITE_URL,
      applicationCategory: 'SecurityApplication',
      operatingSystem: 'Any (web browser)',
      offers: { '@type': 'Offer', price: '0' },
      isAccessibleForFree: true,
      author: { '@type': 'Person', name: 'Abdellah Mohamed' },
    });
    expect(data.author.url).toMatch(/^https:\/\/(www\.)?linkedin\.com\/in\//);
    expect(data.license).toMatch(/MIT/);
  });

  it('JSON-LD cannot close its script element', () => {
    expect(scriptSafeJson({ a: '</script><script>x' })).not.toContain('<');
    expect(JSON.parse(scriptSafeJson({ a: '</script>' }))).toEqual({ a: '</script>' });
  });

  it('canonical and social tags use absolute SITE_URL addresses', () => {
    const tags = headTags();
    const canonical = tags.find((t) => t.attrs?.rel === 'canonical');
    expect(canonical.attrs.href).toBe(SITE_URL);
    const og = Object.fromEntries(
      tags.filter((t) => t.attrs?.property).map((t) => [t.attrs.property, t.attrs.content]),
    );
    expect(og['og:url']).toBe(SITE_URL);
    expect(og['og:image']).toBe(`${SITE_URL}og-image.png`);
    const ld = tags.find((t) => t.attrs?.type === 'application/ld+json');
    expect(JSON.parse(ld.children)['@type']).toBe('WebApplication');
  });
});

describe('redirect site (old GitHub Pages address)', () => {
  it('index.html and 404.html send visitors and crawlers to SITE_URL without JavaScript', () => {
    const site = buildRedirectSite();
    expect(Object.keys(site).sort()).toEqual(['404.html', 'index.html']);
    for (const html of Object.values(site)) {
      expect(html).toContain(`<meta http-equiv="refresh" content="0; url=${SITE_URL}" />`);
      expect(html).toContain(`<link rel="canonical" href="${SITE_URL}" />`);
      expect(html).toContain('<meta name="robots" content="noindex" />');
      expect(html).toContain('MetaScrub is now Exifade.');
      expect(html).toContain(`Exifade has moved to <a href="${SITE_URL}">${SITE_URL}</a>`);
      expect(html).not.toMatch(/<script/i);
    }
  });

  it('escapes the target URL', () => {
    expect(buildRedirectPage('https://x.test/"><b>')).not.toContain('"><b>');
  });

  it('the committed redirect-site/ matches site.config.js', () => {
    for (const [name, html] of Object.entries(buildRedirectSite())) {
      const committed = readFileSync(
        new URL(`../../redirect-site/${name}`, import.meta.url),
        'utf8',
      );
      expect(committed, `run npm run build:redirect`).toBe(html);
    }
  });
});
