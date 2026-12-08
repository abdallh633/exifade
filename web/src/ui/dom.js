/**
 * Tiny DOM helpers shared by the UI modules.
 *
 * Text always goes in through textContent, never innerHTML: metadata is
 * attacker-controlled and could contain HTML.
 */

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
 * A `type="button"` button (so it never submits a form).
 * @param {Document} doc
 * @param {string} [text]
 * @param {string} [className]
 * @returns {HTMLButtonElement}
 */
export function button(doc, text, className) {
  const node = /** @type {HTMLButtonElement} */ (el(doc, 'button', undefined, className));
  if (text !== undefined) setIconText(node, text);
  node.type = 'button';
  return node;
}

// Emoji and symbols used as decoration in our own UI strings ("🧹 Clean", "Re-encoded ⚠️").
const ICON =
  /([\p{Extended_Pictographic}\u2190-\u21FF\u2460-\u24FF\u25A0-\u25FF\u2700-\u27BF\u2B00-\u2BFF]\uFE0F?)/u;

/**
 * Put one of our own UI strings into `node`, wrapping each icon in an `aria-hidden` span,
 * so screen readers say "Clean" instead of "broom Clean". textContent stays the same.
 * Only for fixed UI text: metadata values go through `el()` untouched.
 * @param {HTMLElement} node
 * @param {string} text
 */
export function setIconText(node, text) {
  const doc = node.ownerDocument;
  const parts = text.split(ICON).filter((part) => part !== '');
  node.replaceChildren(
    ...parts.map((part) => {
      if (!ICON.test(part)) return part;
      const icon = doc.createElement('span');
      icon.className = 'ui-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = part;
      return icon;
    }),
  );
}

/**
 * `el()` for fixed UI text that may contain icons (see setIconText).
 * @param {Document} doc
 * @param {string} tag
 * @param {string} text
 * @param {string} [className]
 */
export function iconEl(doc, tag, text, className) {
  const node = el(doc, tag, undefined, className);
  setIconText(node, text);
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
