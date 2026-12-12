/**
 * Cleaning options: keep the rotation, keep the colour profile. Saved in localStorage
 * when the browser allows it; otherwise the defaults are used.
 */

import { el, uniqueId } from './dom.js';
import { icon } from './icons.js';

export const OPTIONS_KEY = 'exifade.options.v1';

/** @typedef {{ keepOrientation: boolean, keepColorProfile: boolean }} CleaningOptions */

/** @type {Readonly<CleaningOptions>} */
export const DEFAULT_OPTIONS = Object.freeze({ keepOrientation: true, keepColorProfile: true });

const FIELDS = [
  {
    key: /** @type {const} */ ('keepOrientation'),
    label: 'Keep photo rotation',
    hint: 'Prevents photos from appearing sideways. Only the rotation value is kept, nothing else.',
  },
  {
    key: /** @type {const} */ ('keepColorProfile'),
    label: 'Keep colour profile',
    hint: 'Keeps colours accurate. Contains no personal data in normal photos.',
  },
];

/**
 * @param {CleaningOptions|null|undefined} a
 * @param {CleaningOptions|null|undefined} b
 */
export function sameOptions(a, b) {
  return !!a && !!b && FIELDS.every(({ key }) => a[key] === b[key]);
}

/** localStorage, or null when reading it throws (blocked storage, some private modes). */
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {object} [deps]
 * @param {Pick<Storage, 'getItem'|'setItem'>|null} [deps.storage]
 */
export function createOptionsStore({ storage = defaultStorage() } = {}) {
  /** @type {CleaningOptions} */
  let options = { ...DEFAULT_OPTIONS };
  try {
    const saved = JSON.parse(storage?.getItem(OPTIONS_KEY) ?? 'null');
    for (const { key } of FIELDS) {
      if (typeof saved?.[key] === 'boolean') options[key] = saved[key];
    }
  } catch {
    // Broken or blocked storage: keep the defaults.
  }
  /** @type {Set<(options: CleaningOptions) => void>} */
  const listeners = new Set();

  return {
    /** @returns {CleaningOptions} a copy */
    get() {
      return { ...options };
    },
    /** @param {Partial<CleaningOptions>} changes */
    set(changes) {
      const next = { ...options };
      for (const { key } of FIELDS) {
        if (typeof changes[key] === 'boolean') next[key] = changes[key];
      }
      if (sameOptions(next, options)) return;
      options = next;
      try {
        storage?.setItem(OPTIONS_KEY, JSON.stringify(options));
      } catch {
        // Not saved, but still used for this visit.
      }
      for (const listener of listeners) listener({ ...options });
    },
    /**
     * @param {(options: CleaningOptions) => void} listener
     * @returns {() => void} unsubscribe
     */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** @typedef {ReturnType<typeof createOptionsStore>} OptionsStore */

/**
 * The collapsed "Cleaning options" panel.
 * @param {object} input
 * @param {OptionsStore} input.store
 * @param {Document} [input.doc]
 * @returns {HTMLDetailsElement}
 */
export function createOptionsPanel({ store, doc = document }) {
  const details = /** @type {HTMLDetailsElement} */ (
    el(doc, 'details', undefined, 'options-panel')
  );
  const summary = el(doc, 'summary');
  summary.append(
    icon(doc, 'sliders-horizontal'),
    el(doc, 'span', 'Cleaning options'),
    icon(doc, 'chevron-down'),
  );
  details.append(summary);
  const body = el(doc, 'div', undefined, 'options-body');
  details.append(body);
  const current = store.get();
  for (const { key, label, hint } of FIELDS) {
    const id = uniqueId('option');
    const hintId = `${id}-hint`;
    const row = el(doc, 'div', undefined, 'option');
    const input = /** @type {HTMLInputElement} */ (el(doc, 'input'));
    input.type = 'checkbox';
    input.id = id;
    input.name = key;
    input.checked = current[key];
    input.setAttribute('aria-describedby', hintId);
    input.addEventListener('change', () => store.set({ [key]: input.checked }));
    const text = el(doc, 'label', label);
    text.setAttribute('for', id);
    const help = el(doc, 'p', hint, 'hint');
    help.id = hintId;
    row.append(input, text, help);
    body.append(row);
  }
  // Keep the boxes in step if the options change elsewhere.
  store.subscribe((options) => {
    for (const input of details.querySelectorAll('input')) {
      input.checked = options[/** @type {keyof CleaningOptions} */ (input.name)];
    }
  });
  return details;
}
