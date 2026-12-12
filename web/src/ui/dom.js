/**
 * Tiny DOM helpers shared by the UI modules.
 *
 * Text always goes in through textContent, never innerHTML: metadata is
 * attacker-controlled and could contain HTML.
 */

import { icon } from './icons.js';

/**
 * Create an element with optional text and class.
 * @param {Document} doc
 * @param {string} tag
 * @param {string} [text]
 * @param {string} [className]
 * @returns {HTMLElement}
 */
export function el(doc, tag, text, className) {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/**
 * A `type="button"` button (so it never submits a form), with an optional icon.
 * @param {Document} doc
 * @param {string} [text]
 * @param {string} [className]
 * @param {string} [iconName]  a Lucide icon from ui/icons.js, drawn before the text
 * @returns {HTMLButtonElement}
 */
export function button(doc, text, className, iconName) {
  const node = /** @type {HTMLButtonElement} */ (el(doc, 'button', undefined, className));
  if (text !== undefined) setButtonContent(node, text, iconName);
  node.type = 'button';
  return node;
}

/**
 * Replace a button's content with an optional icon and a text label. The icon is
 * hidden from screen readers, so `textContent` (and the accessible name) is the text.
 * @param {HTMLElement} node
 * @param {string} text
 * @param {string} [iconName]
 */
export function setButtonContent(node, text, iconName) {
  const doc = node.ownerDocument;
  const label = el(doc, 'span', text, 'button-label');
  node.replaceChildren(...(iconName ? [icon(doc, iconName)] : []), label);
}

/**
 * An element that starts with an icon, then the text (status lines, list items).
 * @param {Document} doc
 * @param {string} tag
 * @param {string} iconName
 * @param {string} text
 * @param {string} [className]
 */
export function withIcon(doc, tag, iconName, text, className) {
  const node = el(doc, tag, undefined, className);
  node.append(icon(doc, iconName), el(doc, 'span', text));
  return node;
}

let idCounter = 0;

/**
 * A page-unique id for aria-controls / aria-labelledby links.
 * @param {string} prefix
 */
export function uniqueId(prefix) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

/**
 * Make `trigger` show and hide `panel`, keeping aria-expanded in step.
 * @param {HTMLButtonElement} trigger
 * @param {HTMLElement} panel
 * @param {boolean} open  initial state
 * @param {(open: boolean) => void} [onToggle]
 * @returns {(open?: boolean) => void}  sets the state (toggles when no argument)
 */
export function linkDisclosure(trigger, panel, open, onToggle) {
  if (!panel.id) panel.id = uniqueId('panel');
  trigger.setAttribute('aria-controls', panel.id);
  const set = (/** @type {boolean} */ state) => {
    trigger.setAttribute('aria-expanded', String(state));
    panel.hidden = !state;
    onToggle?.(state);
  };
  set(open);
  trigger.addEventListener('click', () => set(trigger.getAttribute('aria-expanded') !== 'true'));
  return (state) => set(state ?? trigger.getAttribute('aria-expanded') !== 'true');
}

/**
 * Keeps track of object URLs so a card can revoke all of them when it goes away.
 * @param {Pick<typeof URL, 'createObjectURL'|'revokeObjectURL'>} [urlApi]
 */
export function createUrlTracker(urlApi = URL) {
  /** @type {Set<string>} */
  const urls = new Set();
  return {
    /** @param {Blob} blob */
    create(blob) {
      const url = urlApi.createObjectURL(blob);
      urls.add(url);
      return url;
    },
    /** @param {string} url */
    revoke(url) {
      if (urls.delete(url)) urlApi.revokeObjectURL(url);
    },
    revokeAll() {
      for (const url of urls) urlApi.revokeObjectURL(url);
      urls.clear();
    },
    get size() {
      return urls.size;
    },
  };
}

/** @typedef {ReturnType<typeof createUrlTracker>} UrlTracker */
