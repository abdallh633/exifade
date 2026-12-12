/**
 * "No photo handy? Try a sample": loads public/sample.jpg (a fixture with fake data only)
 * from this site and runs it through the normal analyse path. A same-origin GET for a
 * file of our own: nothing about the visitor is sent.
 */

import { button, el, withIcon } from './dom.js';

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
  wrap.append(el(doc, 'span', 'No photo at hand?', 'sample-lead'));
  const trigger = button(
    doc,
    'Try a sample photo',
    'button button-ghost button-sm sample-button',
    'image',
  );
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

export const EMPTY_TEXT = 'Processed on your device. Nothing is uploaded.';

/**
 * The quiet line under the drop zone before any photo is loaded.
 * @param {Document} [doc]
 */
export function createEmptyState(doc = document) {
  return withIcon(doc, 'p', 'lock', EMPTY_TEXT, 'empty-note');
}
