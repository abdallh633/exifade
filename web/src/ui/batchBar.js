/**
 * "Clean all" and "Download all (ZIP)" for the summary bar, with progress and Cancel.
 * The cleaning itself is each card's own clean(), run one by one by core/batch.js.
 */

import { runBatch } from '../core/batch.js';
import { makeZip, zipFileName } from '../core/zip.js';
import { button, createUrlTracker, el } from './dom.js';
import { downloadBlob } from './download.js';

/** @typedef {import('./fileCard.js').Card} Card */

/** @param {number} n @param {string} one @param {string} many */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Cards that can be cleaned. */
const cleanable = (/** @type {Card[]} */ cards) => cards.filter((c) => c.canClean);

/** Already cleaned with the current options: nothing to do. */
export const isUpToDate = (/** @type {Card} */ card) => card.state === 'done' && !card.isStale;

/** Cleaned and verified clean: may go in the ZIP. */
export const isZipReady = (/** @type {Card} */ card) =>
  isUpToDate(card) && card.cleaned?.verified === true;

/**
 * What the ZIP leaves out, in plain words.
 * @param {Card[]} cards
 */
export function zipNotes(cards) {
  const notes = [];
  const list = cleanable(cards);
  const unverified = list.filter(
    (c) => c.state === 'failed' || (c.state === 'done' && !c.cleaned?.verified),
  ).length;
  const notCleaned = list.filter(
    (c) => c.state === 'idle' || (c.state === 'done' && c.isStale),
  ).length;
  if (unverified) {
    notes.push(
      `${plural(unverified, 'file was', 'files were')} not added because ${unverified === 1 ? 'it' : 'they'} could not be verified clean.`,
    );
  }
  if (notCleaned) {
    notes.push(
      `${plural(notCleaned, 'file was', 'files were')} not added because ${notCleaned === 1 ? 'it has' : 'they have'} not been cleaned yet.`,
    );
  }
  return notes;
}

/**
 * @param {import('../core/batch.js').BatchResult} result
 */
export function batchResultText(result) {
  if (result.limitError) return result.limitError;
  const failed = result.failed.filter((f) => f.error !== 'removed');
  const parts = [];
  parts.push(
    result.done ? `Cleaned ${plural(result.done, 'file', 'files')}.` : 'Nothing was cleaned.',
  );
  if (failed.length) {
    parts.push(
      `${plural(failed.length, 'file', 'files')} could not be cleaned: ${failed.map((f) => f.name).join(', ')}.`,
    );
  }
  if (result.skipped)
    parts.push(`${plural(result.skipped, 'file was', 'files were')} already clean.`);
  if (result.cancelled) parts.push('Stopped before the end.');
  return parts.join(' ');
}

/**
 * @param {object} input
 * @param {() => Card[]} input.getCards
 * @param {Document} [input.doc]
 * @param {typeof makeZip} [input.zip]  injectable for tests
 * @param {Pick<typeof URL, 'createObjectURL'|'revokeObjectURL'>} [input.urlApi]
 * @param {() => Date} [input.now]
 */
export function createBatchBar({
  getCards,
  doc = document,
  zip = makeZip,
  urlApi,
  now = () => new Date(),
}) {
  const urls = createUrlTracker(urlApi);
  const element = el(doc, 'div', undefined, 'batch-bar');

  const cleanAll = button(doc, 'Clean all', 'button button-primary button-sm clean-all', 'eraser');
  const zipButton = button(
    doc,
    'Download all (ZIP)',
    'button button-secondary button-sm zip-button',
    'download',
  );
  zipButton.hidden = true;
  const cancel = button(doc, 'Cancel', 'button button-ghost button-sm cancel-button');
  cancel.hidden = true;
  const progress = /** @type {HTMLProgressElement} */ (
    el(doc, 'progress', undefined, 'batch-progress')
  );
  progress.hidden = true;
  progress.max = 1;
  progress.value = 0;
  const status = el(doc, 'p', '', 'batch-status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('role', 'status');

  const controls = el(doc, 'div', undefined, 'batch-controls');
  controls.append(cleanAll, zipButton, progress, cancel);
  element.append(controls, status);
  progress.setAttribute('aria-label', 'Cleaning progress');

  /** @type {AbortController|null} */
  let controller = null;
  let zipping = false;

  const update = () => {
    const cards = getCards();
    const running = !!controller;
    const todo = cleanable(cards).filter((c) => !isUpToDate(c));
    cleanAll.disabled = running || todo.length === 0;
    zipButton.hidden = !cards.some(isZipReady);
    zipButton.disabled = running || zipping;
    cancel.hidden = !running;
    progress.hidden = !running;
  };

  cleanAll.addEventListener('click', async () => {
    if (controller) return;
    controller = new AbortController();
    status.textContent = 'Starting…';
    update();
    const items = cleanable(getCards());
    let result;
    try {
      result = await runBatch(
        items,
        (card) => /** @type {NonNullable<Card['clean']>} */ (card.clean)({ focus: false }),
        {
          shouldSkip: isUpToDate,
          signal: controller.signal,
          onProgress: ({ current, total }) => {
            progress.max = total;
            progress.value = current - 1;
            status.textContent = `Cleaning ${current} of ${total}…`;
          },
        },
      );
    } finally {
      controller = null;
    }
    progress.value = progress.max;
    status.textContent = batchResultText(result);
    update();
    // Focus left the Cancel button when it was hidden: keep it on the bar.
    if (!cancel.isConnected || doc.activeElement === doc.body) cleanAll.focus();
  });

  cancel.addEventListener('click', () => {
    controller?.abort();
    status.textContent = 'Stopping after the current file…';
  });

  zipButton.addEventListener('click', async () => {
    const ready = getCards().filter(isZipReady);
    if (!ready.length || zipping) return;
    zipping = true;
    update();
    status.textContent = 'Making the ZIP…';
    try {
      const entries = ready.map((card) => {
        const cleaned = /** @type {NonNullable<Card['cleaned']>} */ (card.cleaned);
        return { name: cleaned.fileName, data: cleaned.blob };
      });
      const { data } = await zip(entries, { type: 'blob' });
      const name = zipFileName(now());
      downloadBlob(/** @type {Blob} */ (data), name, { urls, doc });
      status.textContent = [
        `Downloaded ${name} with ${plural(entries.length, 'file', 'files')}.`,
        ...zipNotes(getCards()),
      ].join(' ');
    } catch {
      status.textContent = 'The ZIP could not be made. Try downloading the files one by one.';
    } finally {
      zipping = false;
      update();
    }
  });

  return {
    element,
    update,
    /** Stop a running batch and clear the status (used by "Clear all"). */
    reset() {
      controller?.abort();
      status.textContent = '';
      update();
    },
    get running() {
      return !!controller;
    },
    destroy() {
      controller?.abort();
      urls.revokeAll();
    },
  };
}
