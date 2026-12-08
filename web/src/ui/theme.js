/**
 * Colour theme toggle: Auto → Light → Dark. Auto follows the system setting.
 *
 * public/theme-init.js applies the saved choice before the first paint (no inline script,
 * because the CSP blocks those); this module keeps it up to date afterwards. Both use the
 * same storage key and the same `data-theme` / `data-theme-mode` attributes on <html>.
 */

import { setIconText } from './dom.js';

export const THEME_KEY = 'metascrub.theme';
export const MODES = /** @type {const} */ (['auto', 'light', 'dark']);

/** @typedef {typeof MODES[number]} ThemeMode */

const LABELS = { auto: 'Auto', light: 'Light', dark: 'Dark' };
const ICONS = { auto: '◐', light: '☀', dark: '☾' };
// The top bar's background, so the browser UI around the page matches it.
export const THEME_COLORS = { light: '#ffffff', dark: '#161b22' };

/**
 * @param {string|null|undefined} mode
 * @returns {ThemeMode}
 */
export function normalizeMode(mode) {
  return MODES.includes(/** @type {ThemeMode} */ (mode)) ? /** @type {ThemeMode} */ (mode) : 'auto';
}

/** @param {ThemeMode} mode @returns {ThemeMode} */
export function nextMode(mode) {
  return MODES[(MODES.indexOf(mode) + 1) % MODES.length];
}

/**
 * @param {ThemeMode} mode
 * @param {boolean} systemDark
 * @returns {'light'|'dark'}
 */
export function resolveTheme(mode, systemDark) {
  if (mode === 'auto') return systemDark ? 'dark' : 'light';
  return mode;
}

/**
 * The button's accessible name: the current mode and what a click does.
 * @param {ThemeMode} mode
 */
export function themeLabel(mode) {
  const now = mode === 'auto' ? 'Auto (follows your device)' : LABELS[mode];
  return `Colour theme: ${now}. Switch to ${LABELS[nextMode(mode)]}.`;
}

/**
 * Wire up the toggle button.
 * @param {object} input
 * @param {HTMLButtonElement} input.button
 * @param {Document} [input.doc]
 * @param {Pick<Storage, 'getItem'|'setItem'>|null} [input.storage]
 * @param {MediaQueryList|null} [input.media]  `(prefers-color-scheme: dark)`
 */
export function initThemeToggle({ button, doc = document, storage, media }) {
  const root = doc.documentElement;
  const store = storage === undefined ? safeStorage(doc) : storage;
  const query =
    media === undefined
      ? (doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null)
      : media;

  /** @type {ThemeMode} */
  let mode = 'auto';
  try {
    mode = normalizeMode(store?.getItem(THEME_KEY));
  } catch {
    // Storage can throw when it's blocked: fall back to Auto.
  }

  const apply = () => {
    const theme = resolveTheme(mode, !!query?.matches);
    root.dataset.theme = theme;
    root.dataset.themeMode = mode;
    setIconText(button, ICONS[mode]);
    button.setAttribute('aria-label', themeLabel(mode));
    button.title = themeLabel(mode);
    // Auto: the two <meta name="theme-color" media="…"> tags already follow the system.
    for (const meta of doc.querySelectorAll('meta[name="theme-color"]')) {
      const own = meta.getAttribute('media')?.includes('dark') ? 'dark' : 'light';
      meta.setAttribute('content', THEME_COLORS[mode === 'auto' ? own : theme]);
    }
  };

  button.addEventListener('click', () => {
    mode = nextMode(mode);
    try {
      store?.setItem(THEME_KEY, mode);
    } catch {
      // Not saved, but still applied for this visit.
    }
    apply();
  });
  query?.addEventListener?.('change', () => {
    if (mode === 'auto') apply();
  });
  apply();
  return {
    get mode() {
      return mode;
    },
  };
}

/** @param {Document} doc */
function safeStorage(doc) {
  try {
    return doc.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
