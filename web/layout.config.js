/**
 * The shared page layout for the multi-page build: the top bar, the footer, breadcrumbs,
 * "Related guides" and the call to action are written into every HTML page at build time
 * (and in the dev server) by layoutPlugin(), from site.config.js. Pages stay plain static
 * HTML with no framework; these are just placeholders:
 *
 *   <!--layout:header-->  <!--layout:footer-->  <!--layout:breadcrumbs-->
 *   <!--layout:related-->  <!--layout:cta-->  <!--layout:guide-list-->
 *   {{icon:name}} or {{icon:name:20}}  a Lucide icon (src/ui/icons.js), aria-hidden
 *   {{logo}}  the Exifade mark    {{version}}  the package version
 *
 * The browser never builds HTML from strings: all of this happens in Node.
 */
import { readFileSync } from 'node:fs';
import { ICONS, svgAttributes } from './src/ui/icons.js';
import { AUTHOR, GUIDES, PAGE_META, REPO_URL, pageKey } from './site.config.js';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export const VERSION = pkg.version;

/**
 * The Exifade mark, 24×24: a photo frame (a sun and a hill inside) whose right edge
 * fades away in three dashes. One colour (currentColor), drawn with 2px strokes so it
 * still reads at 16px. public/favicon.svg uses the same shapes (a test keeps them equal).
 */
export const LOGO_SHAPES = [
  ['path', { d: 'M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8' }],
  ['path', { d: 'M4.5 17.5 9.5 12.5 13 16' }],
  ['circle', { cx: '9.5', cy: '8.5', r: '1.5' }],
  ['path', { d: 'M17.5 4h1', opacity: '0.7' }],
  ['path', { d: 'M20 9v2.5', opacity: '0.45' }],
  ['path', { d: 'M17.5 20h1', opacity: '0.25' }],
];

/** @param {string} text */
export function escapeHtml(text) {
  return String(text).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** @param {Record<string, string|number>} attrs */
const attrText = (attrs) =>
  Object.entries(attrs)
    .map(([key, value]) => `${key}="${escapeHtml(String(value))}"`)
    .join(' ');

/** @param {Array<[string, Record<string, string|number>]>} shapes */
const shapesText = (shapes) =>
  shapes.map(([tag, attrs]) => `<${tag} ${attrText(attrs)}/>`).join('');

/** SVG attributes for an inline icon, without xmlns: the HTML parser adds it. */
function inlineAttributes(/** @type {number} */ size) {
  /** @type {Record<string, string|number>} */
  const attrs = { ...svgAttributes(size) };
  delete attrs.xmlns;
  return attrs;
}

/**
 * A Lucide icon as SVG markup (same output as icon() in src/ui/icons.js).
 * @param {string} name
 * @param {number} [size]
 */
export function iconSvg(name, size = 16) {
  const node = ICONS[name];
  if (!node) throw new Error(`layout: unknown icon "${name}"`);
  const attrs = inlineAttributes(size);
  return `<svg ${attrText({ ...attrs, class: `icon icon-${name}` })}>${shapesText(node)}</svg>`;
}

/** @param {number} [size] */
export function logoSvg(size = 24) {
  const attrs = inlineAttributes(size);
  return `<svg ${attrText({ ...attrs, 'stroke-width': 2, class: 'logo-mark' })}>${shapesText(LOGO_SHAPES)}</svg>`;
}

/** public/favicon.svg: the mark in the accent colour, lighter in dark mode. */
export function faviconSvg() {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#2c55c9" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">' +
    '<style>@media (prefers-color-scheme: dark){svg{stroke:#8aa6f6}}</style>' +
    `${shapesText(LOGO_SHAPES)}</svg>\n`
  );
}

const external = (/** @type {string} */ href, /** @type {string} */ text, cls = '') =>
  `<a${cls ? ` class="${cls}"` : ''} href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}<span class="visually-hidden"> (opens in a new tab)</span></a>`;

/**
 * The top bar. `current` is the PAGE_META key, so the right nav link gets aria-current.
 * @param {string|null} current
 */
export function headerHtml(current) {
  const inGuides = !!current && current.startsWith('guides/');
  const link = (/** @type {string} */ href, /** @type {string} */ text, active = false) =>
    `<a href="${href}"${active ? ' aria-current="page"' : ''}>${text}</a>`;
  return `<header class="topbar">
      <div class="topbar-inner">
        <a class="wordmark" href="/"${current === '' ? ' aria-current="page"' : ''}>${logoSvg(24)}<span>Exifade</span></a>
        <nav class="topbar-nav" aria-label="Main">
          ${link('/#how', 'How it works')}
          ${link('/guides/', 'Guides', inGuides)}
          ${link('/#faq', 'FAQ')}
          ${external(REPO_URL, `GitHub${iconSvg('arrow-up-right', 14)}`, 'nav-external')}
        </nav>
        <button type="button" class="icon-button theme-toggle" id="theme-toggle" aria-label="Colour theme">
          <span class="theme-icon theme-icon-auto">${iconSvg('sun-moon')}</span>
          <span class="theme-icon theme-icon-light">${iconSvg('sun')}</span>
          <span class="theme-icon theme-icon-dark">${iconSvg('moon')}</span>
        </button>
      </div>
    </header>`;
}

/** The footer: links in columns, then the small print with the version in monospace. */
export function footerHtml() {
  const guideLinks = GUIDES.map(
    (g) => `<li><a href="/${g.path}">${escapeHtml(g.short)}</a></li>`,
  ).join('\n              ');
  return `<footer class="site-footer">
      <div class="footer-inner">
        <div class="footer-top">
          <div class="footer-brand">
            <a class="wordmark" href="/">${logoSvg(20)}<span>Exifade</span></a>
            <p>See and remove photo metadata. Processed on your device; nothing is uploaded.</p>
          </div>
          <nav class="footer-nav" aria-label="Footer">
            <div>
              <h2>Tool</h2>
              <ul>
                <li><a href="/">Check a photo</a></li>
                <li><a href="/#how">How it works</a></li>
                <li><a href="/#privacy">Privacy</a></li>
                <li><a href="/#faq">FAQ</a></li>
              </ul>
            </div>
            <div>
              <h2>Guides</h2>
              <ul>
              ${guideLinks}
              </ul>
            </div>
            <div>
              <h2>Project</h2>
              <ul>
                <li>${external(REPO_URL, 'Source code')}</li>
                <li>${external(`${REPO_URL}/blob/main/SECURITY.md`, 'Security policy')}</li>
                <li>${external(`${REPO_URL}/blob/main/CHANGELOG.md`, 'Changelog')}</li>
              </ul>
            </div>
          </nav>
        </div>
        <div class="footer-bottom">
          <p>MIT licence · Made by ${external(AUTHOR.url, escapeHtml(AUTHOR.name))}</p>
          <p class="mono"><span id="app-version">v${escapeHtml(VERSION)}</span></p>
        </div>
      </div>
    </footer>`;
}

/**
 * Breadcrumbs for a guide or the guides index (the BreadcrumbList JSON-LD matches).
 * @param {string} key
 */
export function breadcrumbItems(key) {
  const meta = PAGE_META[key];
  /** @type {Array<{name: string, path: string}>} */
  const items = [{ name: 'Exifade', path: '' }];
  if (key.startsWith('guides/')) items.push({ name: 'Guides', path: 'guides/' });
  if (meta?.kind === 'article') items.push({ name: meta.short ?? meta.title, path: key });
  return items;
}

/** @param {string} key */
export function breadcrumbsHtml(key) {
  const items = breadcrumbItems(key);
  const parts = items.map((item, i) =>
    i === items.length - 1
      ? `<li><a href="/${item.path}" aria-current="page">${escapeHtml(item.name)}</a></li>`
      : `<li><a href="/${item.path}">${escapeHtml(item.name)}</a>${iconSvg('chevron-right', 14)}</li>`,
  );
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><ol>${parts.join('')}</ol></nav>`;
}

/** "Related guides": every other guide. @param {string} key */
export function relatedHtml(key) {
  const items = GUIDES.filter((g) => g.path !== key)
    .map(
      (g) =>
        `<li><a href="/${g.path}"><span class="related-title">${escapeHtml(g.headline)}</span><span class="related-text">${escapeHtml(g.description)}</span></a></li>`,
    )
    .join('');
  return `<aside class="related" aria-labelledby="related-title"><h2 id="related-title">Related guides</h2><ul>${items}</ul></aside>`;
}

/** All guides as a list of links (home page and the guides index). */
export function guideListHtml() {
  const items = GUIDES.map(
    (g) =>
      `<li><a href="/${g.path}"><span class="guide-title">${escapeHtml(g.headline)}</span><span class="guide-text">${escapeHtml(g.description)}</span>${iconSvg('arrow-right')}</a></li>`,
  ).join('');
  return `<ul class="guide-list">${items}</ul>`;
}

/** The call to action to the tool, used inside guides. */
export function ctaHtml() {
  return `<aside class="cta" aria-label="Check a photo with Exifade">
        <div>
          <p class="cta-title">Check a photo now</p>
          <p>Exifade shows the hidden data in a photo and removes it without changing the image. It runs in your browser; the photo is never uploaded.</p>
        </div>
        <a class="button button-primary" href="/#tool">Open Exifade${iconSvg('arrow-right')}</a>
      </aside>`;
}

/**
 * Fill the placeholders of one page.
 * @param {string} html
 * @param {string|null} key  PAGE_META key
 */
export function renderLayout(html, key) {
  return html
    .replaceAll('<!--layout:header-->', headerHtml(key))
    .replaceAll('<!--layout:footer-->', footerHtml())
    .replaceAll('<!--layout:breadcrumbs-->', key === null ? '' : breadcrumbsHtml(key))
    .replaceAll('<!--layout:related-->', key === null ? '' : relatedHtml(key))
    .replaceAll('<!--layout:cta-->', ctaHtml())
    .replaceAll('<!--layout:guide-list-->', guideListHtml())
    .replaceAll('{{logo}}', logoSvg(24))
    .replaceAll('{{version}}', escapeHtml(VERSION))
    .replace(/\{\{icon:([a-z0-9-]+)(?::(\d+))?\}\}/g, (_m, name, size) =>
      iconSvg(name, size ? Number(size) : 16),
    );
}

/**
 * Vite plugin: the layout on every page (dev and build), and a preload link for the main
 * font file once its hashed name is known (build only).
 * @returns {import('vite').Plugin[]}
 */
export function layoutPlugin() {
  return [
    {
      name: 'exifade-layout',
      transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
          const key = pageKey(ctx.path);
          const out = renderLayout(html, key);
          if (/\{\{|<!--layout:/.test(out)) {
            throw new Error(`layout: an unknown placeholder is left in ${ctx.path}`);
          }
          return out;
        },
      },
    },
    {
      name: 'exifade-font-preload',
      transformIndexHtml: {
        order: 'post',
        handler(_html, ctx) {
          const font = Object.keys(ctx.bundle ?? {}).find((name) =>
            /inter-latin-wght-normal-[\w-]+\.woff2$/.test(name),
          );
          if (!font) return [];
          return [
            {
              tag: 'link',
              attrs: {
                rel: 'preload',
                href: `/${font}`,
                as: 'font',
                type: 'font/woff2',
                crossorigin: '',
              },
              injectTo: 'head',
            },
          ];
        },
      },
    },
  ];
}
