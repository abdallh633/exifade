/**
 * "No photo handy? Try a sample": loads public/sample.jpg (a fixture with fake data only)
 * from this site and runs it through the normal analyse path. A same-origin GET for a
 * file of our own: nothing about the visitor is sent.
 */

import { button, el } from './dom.js';

export const SAMPLE_NAME = 'sample.jpg';

/**
 * @param {object} input
 * @param {(files: File[]) => void | Promise<void>} input.onFiles
 * @param {string} [input.baseUrl]  the site's base path (import.meta.env.BASE_URL)
 * @param {typeof fetch} [input.fetchImpl]
 * @param {Document} [input.doc]
 */
export function createSampleButton({ onFiles, baseUrl = '/', fetchImpl, doc = document }) {
  const wrap = el(doc, 'p', undefined, 'sample-row');
  const trigger = button(doc, 'No photo handy? Try a sample', 'link-button sample-button');
  const error = el(doc, 'span', '', 'sample-error');
  error.setAttribute('role', 'status');
  wrap.append(trigger, error);

  trigger.addEventListener('click', async () => {
    trigger.disabled = true;
    error.textContent = '';
    try {
      const load = fetchImpl ?? doc.defaultView?.fetch.bind(doc.defaultView);
      if (!load) throw new Error('fetch is not available');
      const response = await load(`${baseUrl}${SAMPLE_NAME}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      await onFiles([new File([blob], SAMPLE_NAME, { type: 'image/jpeg' })]);
    } catch {
      error.textContent = 'The sample could not be loaded.';
    } finally {
      trigger.disabled = false;
    }
  });
  return wrap;
}

/**
 * The 3-step strip shown under the drop zone before any photo is loaded.
 * @param {Document} [doc]
 */
export function createEmptyState(doc = document) {
  const list = el(doc, 'ol', undefined, 'empty-steps');
  list.setAttribute('aria-label', 'What happens next');
  for (const [n, text] of [
    ['1', 'Drop a photo'],
    ['2', 'See what it reveals'],
    ['3', 'Clean & download'],
  ]) {
    const item = el(doc, 'li');
    const number = el(doc, 'span', n, 'step-number');
    number.setAttribute('aria-hidden', 'true');
    item.append(number, text);
    list.append(item);
  }
  return list;
}
