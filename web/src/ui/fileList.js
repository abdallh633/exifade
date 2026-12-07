/**
 * Keeps the list of result cards: add, remove, clear. Removing a card always calls its
 * destroy(), so object URLs are revoked and maps are torn down.
 */

import { el } from './dom.js';

/**
 * @param {object} [options]
 * @param {(cards: import('./fileCard.js').Card[]) => void} [options.onChange]
 * @param {Document} [options.doc]
 */
export function createFileList({ onChange, doc = document } = {}) {
  const element = el(doc, 'div', undefined, 'results');
  /** @type {import('./fileCard.js').Card[]} */
  const cards = [];

  const changed = () => onChange?.([...cards]);

  return {
    element,
    /** @param {import('./fileCard.js').Card} card */
    add(card) {
      cards.push(card);
      element.append(card.element);
      changed();
    },
    /** @param {import('./fileCard.js').Card} card */
    remove(card) {
      const index = cards.indexOf(card);
      if (index === -1) return;
      // Keep keyboard focus nearby instead of dropping it to <body>.
      const next = cards[index + 1] ?? cards[index - 1];
      cards.splice(index, 1);
      card.destroy();
      card.element.remove();
      changed();
      next?.element.querySelector('button')?.focus();
    },
    clear() {
      for (const card of cards.splice(0)) {
        card.destroy();
        card.element.remove();
      }
      changed();
    },
    get cards() {
      return [...cards];
    },
  };
}
