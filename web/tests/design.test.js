/**
 * Design rules that tests can hold: no emoji in our UI or static pages, colour contrast of
 * the text tokens (light and dark), and one source for the logo.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOGO_SHAPES, faviconSvg } from '../layout.config.js';
import { HTML_ENTRIES } from '../site.config.js';
import { ICONS } from '../src/ui/icons.js';

const ROOT = path.resolve(import.meta.dirname, '..');

// Emoji and the pictographic symbols the old design used as icons (◐ ☀ ☾ ✓ ✕ ⬇ ▾ ⓘ …):
// arrows, enclosed alphanumerics, geometric shapes, misc symbols, dingbats. U+FE0F, the
// emoji variation selector, is outside the class: it only ever follows another character.
const EMOJI = new RegExp(
  String.raw`[\p{Extended_Pictographic}\u{1F000}-\u{1FAFF}←-⇿①-⓿■-◿☀-➿⬀-⯿]|️`,
  'u',
);
// Arrows used as text in sizes ("10.6 KB → 7.9 KB") are content, not icons.
// © is the OpenStreetMap attribution, which its licence requires.
const ALLOWED = new Set(['→', '©']);

/** @param {string} text */
function emojiIn(text) {
  return [...text].filter((ch) => EMOJI.test(ch) && !ALLOWED.has(ch));
}

/** @param {string} dir @returns {string[]} */
function filesIn(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesIn(full) : [full];
  });
}

/** String literals and template text of a JS file (comments left out). */
function stringLiterals(/** @type {string} */ source) {
  const out = [];
  const re = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of code.matchAll(re)) out.push(m[2]);
  return out;
}

describe('no emoji in the UI', () => {
  it('none in the HTML pages (home, guides, 404)', () => {
    for (const entry of HTML_ENTRIES) {
      const file = path.join(ROOT, entry.endsWith('.html') ? entry : `${entry}index.html`);
      expect(emojiIn(readFileSync(file, 'utf8')), file).toEqual([]);
    }
  });

  it('none in the string literals of src/ui/, src/main.js, src/page.js and the layout', () => {
    const files = [
      ...filesIn(path.join(ROOT, 'src', 'ui')),
      path.join(ROOT, 'src', 'main.js'),
      path.join(ROOT, 'src', 'page.js'),
      path.join(ROOT, 'layout.config.js'),
    ];
    for (const file of files) {
      const found = stringLiterals(readFileSync(file, 'utf8')).flatMap(emojiIn);
      expect(found, file).toEqual([]);
    }
  });

  it('the scanner itself finds emoji and the old icon symbols', () => {
    expect(emojiIn('Clean 🧹 ⬇ ✓ ◐ ⚙️ ⓘ')).toHaveLength(7);
    expect(emojiIn('10.6 KB → 7.9 KB · plain text')).toEqual([]);
  });
});

describe('icons', () => {
  it('every icon is Lucide data: paths and shapes only', () => {
    for (const [name, node] of Object.entries(ICONS)) {
      expect(node.length, name).toBeGreaterThan(0);
      for (const [tag] of node) {
        expect(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']).toContain(tag);
      }
    }
  });
});

// ---------------------------------------------------------------- colour contrast

/** @param {string} hex */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {string} a @param {string} b */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The custom properties of one block in tokens.css. */
function tokens(/** @type {string} */ selector) {
  const css = readFileSync(path.join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]),
  );
}

describe('colour tokens', () => {
  const light = tokens(':root');
  const dark = { ...light, ...tokens(":root[data-theme='dark']") };

  for (const [name, theme] of [
    ['light', light],
    ['dark', dark],
  ]) {
    it(`${name}: text, muted text and links are ≥ 4.5:1 on every surface`, () => {
      for (const bg of ['bg', 'surface', 'surface-2']) {
        for (const fg of ['fg', 'fg-2', 'muted', 'accent']) {
          expect(contrast(theme[fg], theme[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(contrast(theme['accent-fg'], theme.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: each severity colour is ≥ 4.5:1 on its own tint and on the surface`, () => {
      for (const level of ['critical', 'high', 'medium', 'low', 'clean', 'none']) {
        expect(contrast(theme[level], theme[`${level}-bg`]), level).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme[level], theme.surface), level).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme[level], theme['surface-2']), level).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('logo', () => {
  it('public/favicon.svg is generated from the same shapes as the top bar mark', () => {
    const favicon = readFileSync(path.join(ROOT, 'public', 'favicon.svg'), 'utf8');
    expect(favicon).toBe(faviconSvg());
    expect(LOGO_SHAPES.length).toBeGreaterThan(3);
    expect(favicon).toContain('prefers-color-scheme: dark');
  });
});
