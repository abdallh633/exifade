/**
 * One result card. Two columns on wide screens: the preview (with the hidden thumbnail
 * inset), name, type, size and the file anatomy bar on the left; the risk summary and the
 * findings on the right. Then the actions and their panels (clean result, map, fields).
 *
 * All text from the file goes through textContent, never innerHTML: metadata is
 * attacker-controlled and could contain HTML.
 */

import { blockSeverities } from '../core/anatomy.js';
import { cleanFileName } from '../core/filename.js';
import { formatSize } from '../core/format.js';
import {
  GENERIC_FAILURE,
  failureMessage,
  renderCleanDone,
  renderCleanFailed,
} from './cleanPanel.js';
import { createAnatomyBar } from './anatomyBar.js';
import { button, createUrlTracker, el, setButtonContent, withIcon } from './dom.js';
import { downloadBlob } from './download.js';
import { renderFindings } from './findingsList.js';
import { icon } from './icons.js';
import { createMapControl } from './map.js';
import { createMetadataTable } from './metadataTable.js';
import { DEFAULT_OPTIONS, sameOptions } from './options.js';
import { renderRiskBadge } from './riskBadge.js';
import { isJpeg } from './thumbnailPreview.js';

/** File extensions and the type they should contain. */
const EXTENSION_TYPES = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
  heif: 'heic',
  avif: 'avif',
  gif: 'gif',
  tif: 'tiff',
  tiff: 'tiff',
};

export const TYPE_NAMES = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  heic: 'HEIC',
  avif: 'AVIF',
  gif: 'GIF',
  tiff: 'TIFF',
  unknown: 'Unknown',
};

/**
 * "PNG file named .jpg" when the extension doesn't match the real type, else null.
 * @param {string} fileName
 * @param {string} type
 * @returns {string|null}
 */
export function extensionMismatch(fileName, type) {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1 || type === 'unknown') return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  const expectedType = EXTENSION_TYPES[/** @type {keyof typeof EXTENSION_TYPES} */ (ext)];
  if (!expectedType || expectedType === type) return null;
  return `${TYPE_NAMES[/** @type {keyof typeof TYPE_NAMES} */ (type)]} file named .${ext}`;
}

/**
 * @typedef {'idle'|'cleaning'|'done'|'failed'} CleanState
 */

/**
 * @typedef {object} CleanedFile
 * @property {Blob} blob
 * @property {string} fileName  sanitized download name
 * @property {boolean} verified  verifyClean() said clean === true
 * @property {import('./options.js').CleaningOptions} options  the options it was cleaned with
 */

/**
 * @typedef {object} Card
 * @property {HTMLElement} element
 * @property {string} [name]
 * @property {number} [size]
 * @property {import('../core/reader.js').MetadataResult|null} result
 * @property {import('../core/risk.js').RiskReport|null} report
 * @property {boolean} [canClean]
 * @property {CleanState} [state]
 * @property {CleanedFile|null} [cleaned]
 * @property {boolean} [isStale]  cleaned with options that have changed since
 * @property {(options?: {focus?: boolean}) => Promise<{ok: boolean, error?: string}>} [clean]
 * @property {() => void} [download]
 * @property {(options: import('./options.js').CleaningOptions) => void} [setCurrentOptions]
 * @property {() => void} destroy  revokes object URLs, removes the map, drops the cleaned file
 */

/**
 * Photo preview, or a neutral icon when the browser can't show the file (e.g. HEIC).
 * @param {Document} doc
 * @param {Blob|undefined} file
 * @param {boolean} isImage
 * @param {import('./dom.js').UrlTracker} urls
 */
function renderPreview(doc, file, isImage, urls) {
  const box = el(doc, 'div', undefined, 'card-preview');
  const placeholder = () => {
    const holder = el(doc, 'span', undefined, 'preview-placeholder');
    holder.append(icon(doc, isImage ? 'file-image' : 'file', 24));
    box.replaceChildren(holder);
  };
  if (!file || !isImage) {
    placeholder();
    return box;
  }
  const img = /** @type {HTMLImageElement} */ (el(doc, 'img'));
  const url = urls.create(file);
  img.alt = '';
  img.decoding = 'async';
  img.loading = 'lazy';
  img.addEventListener('error', () => {
    urls.revoke(url);
    placeholder();
  });
  img.src = url;
  box.append(img);
  return box;
}

/**
 * The hidden thumbnail, small, in the corner of the preview: the thing people don't
 * expect to be in their file. Only for JPEG thumbnails the reader kept.
 * @param {Document} doc
 * @param {Uint8Array|null|undefined} data
 * @param {import('./dom.js').UrlTracker} urls
 */
function renderThumbnailInset(doc, data, urls) {
  if (!isJpeg(data)) return null;
  const inset = el(doc, 'figure', undefined, 'thumb-inset');
  const img = /** @type {HTMLImageElement} */ (el(doc, 'img'));
  img.src = urls.create(new Blob([/** @type {BlobPart} */ (data)], { type: 'image/jpeg' }));
  img.alt = 'The hidden thumbnail stored inside this file';
  img.decoding = 'async';
  inset.append(img, el(doc, 'figcaption', 'Hidden thumbnail'));
  return inset;
}

/**
 * Header: name (ellipsis + full name in title) and the type/size line.
 * @param {Document} doc
 * @param {string} name
 * @param {string} meta
 */
function renderHeader(doc, name, meta) {
  const header = el(doc, 'header', undefined, 'card-header');
  const title = el(doc, 'h2', name, 'card-title');
  title.title = name;
  header.append(title, el(doc, 'p', meta, 'card-meta mono'));
  return header;
}

/**
 * Build a result card for one file.
 *
 * @param {object} input
 * @param {string} input.name
 * @param {number} input.size
 * @param {import('../core/reader.js').MetadataResult} input.result
 * @param {import('../core/risk.js').RiskReport} input.report
 * @param {import('../core/anatomy.js').Anatomy|null} [input.anatomy]  for the anatomy bar
 * @param {Record<string, {label: string, icon: string}>} input.categories  rules.categories
 * @param {Blob} [input.file]  the original file, for the preview
 * @param {(card: Card) => void} [input.onRemove]
 * @param {import('./workerClient.js').Engine} [input.engine]  cleans the file (no engine: no Clean button)
 * @param {() => import('./options.js').CleaningOptions} [input.getOptions]
 * @param {(card: Card) => void} [input.onStateChange]  after every clean state change
 * @param {() => Promise<any>} [input.loadLeaflet]  injectable for tests
 * @param {Pick<typeof URL, 'createObjectURL'|'revokeObjectURL'>} [input.urlApi]
 * @param {Document} [input.doc]
 * @returns {Card}
 */
export function createFileCard({
  name,
  size,
  result,
  report,
  anatomy = null,
  categories,
  file,
  onRemove,
  engine,
  getOptions = () => ({ ...DEFAULT_OPTIONS }),
  onStateChange,
  loadLeaflet,
  urlApi,
  doc = document,
}) {
  const urls = createUrlTracker(urlApi);
  /** @type {Array<() => void>} */
  const cleanups = [() => urls.revokeAll()];

  const level = report.assessable ? (report.level ?? 'low') : 'none';
  const element = el(doc, 'article', undefined, `card level-${level}`);
  element.setAttribute('aria-label', name);

  const typeName = TYPE_NAMES[/** @type {keyof typeof TYPE_NAMES} */ (result.type)] ?? result.type;
  const meta = [typeName, formatSize(size)];
  const mismatch = extensionMismatch(name, result.type);
  if (mismatch) meta.push(mismatch);

  const isImage = result.type !== 'unknown';
  const severities = blockSeverities(report, result.fields);
  const grid = el(doc, 'div', undefined, 'card-grid');
  const aside = el(doc, 'div', undefined, 'card-aside');
  const main = el(doc, 'div', undefined, 'card-main');
  const preview = renderPreview(doc, file, isImage, urls);
  if (file && isImage) {
    const inset = renderThumbnailInset(doc, result.thumbnailData, urls);
    if (inset) preview.append(inset);
  }
  aside.append(preview, renderHeader(doc, name, meta.join(' · ')));
  if (anatomy) {
    aside.append(createAnatomyBar({ doc, anatomy, label: 'File anatomy', severities }));
  }
  main.append(renderRiskBadge(doc, report, result.error));

  if (result.error === 'unsupported') {
    main.append(
      withIcon(
        doc,
        'p',
        'circle-x',
        "This doesn't look like an image Exifade can read. Try a JPEG, PNG, WebP or HEIC photo.",
        'message error',
      ),
    );
  } else if (result.error === 'corrupt') {
    main.append(
      withIcon(
        doc,
        'p',
        'circle-x',
        'This file is damaged and no metadata could be read from it.',
        'message error',
      ),
    );
  }
  if (result.malformed && !result.error) {
    main.append(
      withIcon(
        doc,
        'p',
        'triangle-exclamation',
        'Damaged file: some parts could not be read, so there may be more hidden data.',
        'message warning',
      ),
    );
  }

  if (report.assessable) main.append(renderFindings({ doc, report, result, urls }));
  grid.append(aside, main);
  element.append(grid);

  // Action row: Clean first, then map and fields, Remove at the end.
  const actions = el(doc, 'div', undefined, 'card-actions');
  const panels = el(doc, 'div', undefined, 'card-panels');
  if (result.gps) {
    const map = createMapControl({ doc, gps: result.gps, load: loadLeaflet });
    actions.append(map.button);
    panels.append(map.panel);
    cleanups.push(map.destroy);
  }
  if (result.fields.length) {
    const table = createMetadataTable({
      doc,
      report,
      categories,
      containers: result.containers,
    });
    actions.append(table.button);
    panels.append(table.panel);
  }
  const spacer = el(doc, 'span', undefined, 'actions-spacer');
  const remove = button(doc, 'Remove', 'button button-ghost remove-button', 'x');
  remove.setAttribute('aria-label', `Remove ${name}`);
  actions.append(spacer, remove);
  element.append(actions, panels);

  if (result.notes.length) {
    const details = el(doc, 'details', undefined, 'notes');
    const summary = el(doc, 'summary', undefined);
    summary.append(icon(doc, 'chevron-right'), el(doc, 'span', 'Reader notes'));
    details.append(summary);
    const list = el(doc, 'ul');
    for (const note of result.notes) list.append(el(doc, 'li', note));
    details.append(list);
    element.append(details);
  }

  let destroyed = false;
  const canClean = isImage && result.error !== 'unsupported' && !!engine && !!file;
  /** @type {CleanState} */
  let state = 'idle';
  /** @type {CleanedFile|null} */
  let cleaned = null;
  /** @type {HTMLElement|null} */
  let resultPanel = null;
  /** @type {HTMLElement|null} */
  let staleNotice = null;
  /** @type {import('./options.js').CleaningOptions|null} */
  let currentOptions = null;
  /** @type {Promise<{ok: boolean, error?: string}>|null} */
  let running = null;

  const cleanButton = button(doc, 'Clean', 'button button-primary clean-button', 'eraser');
  cleanButton.setAttribute('aria-label', `Clean ${name}`);
  if (canClean) actions.prepend(cleanButton);

  const setState = (/** @type {CleanState} */ next) => {
    state = next;
    element.dataset.cleanState = next;
    const busy = next === 'cleaning';
    element.setAttribute('aria-busy', String(busy));
    cleanButton.disabled = busy || next === 'done';
    // Keep the width while the label changes, so the row doesn't jump.
    if (busy && cleanButton.offsetWidth)
      cleanButton.style.minWidth = `${cleanButton.offsetWidth}px`;
    if (!busy) cleanButton.style.minWidth = '';
    if (busy) setButtonContent(cleanButton, 'Cleaning…', 'loader-circle');
    else if (next === 'done') setButtonContent(cleanButton, 'Cleaned', 'check');
    else setButtonContent(cleanButton, 'Clean', 'eraser');
    cleanButton.classList.toggle('is-loading', busy);
    // The accessible name starts with the visible words (WCAG 2.5.3 "label in name").
    const word = { cleaning: 'Cleaning', done: 'Cleaned' }[next] ?? 'Clean';
    cleanButton.setAttribute('aria-label', `${word} ${name}`);
    element.classList.toggle('cleaned', next === 'done');
    onStateChange?.(card);
  };

  /**
   * @param {{element: HTMLElement, heading: HTMLElement}} panel
   * @param {boolean} focus
   */
  const showPanel = (panel, focus) => {
    resultPanel?.remove();
    staleNotice = null;
    resultPanel = panel.element;
    panels.prepend(panel.element);
    if (focus) {
      panel.heading.focus({ preventScroll: true });
      // Show the whole result, not just its heading at the bottom edge of the screen.
      panel.element.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  };

  const updateStale = () => {
    const stale =
      state === 'done' &&
      !!cleaned &&
      !!currentOptions &&
      !sameOptions(cleaned.options, currentOptions);
    if (stale && !staleNotice && resultPanel) {
      staleNotice = el(doc, 'p', 'Options changed: ', 'message warning stale-notice');
      const again = button(doc, 'Clean again', 'button button-secondary button-sm clean-again');
      again.addEventListener('click', () => card.clean?.());
      staleNotice.append(again);
      resultPanel.querySelector('.clean-heading')?.after(staleNotice);
    } else if (!stale && staleNotice) {
      staleNotice.remove();
      staleNotice = null;
    }
  };

  /**
   * @param {string} message
   * @param {boolean} focus
   */
  const fail = (message, focus) => {
    cleaned = null;
    setState('failed');
    showPanel(renderCleanFailed(doc, { message, onRetry: () => card.clean?.() }), focus);
    return { ok: false, error: message };
  };

  /** @param {boolean} focus */
  const runClean = async (focus) => {
    setState('cleaning');
    const options = getOptions();
    currentOptions = options;
    try {
      // Read the file again: the original bytes aren't kept in memory after analysis.
      const buffer = await /** @type {Blob} */ (file).arrayBuffer();
      const {
        strip,
        verify,
        anatomy: anatomyAfter,
      } = await /** @type {NonNullable<typeof engine>} */ (engine).clean(buffer, {
        ...options,
        orientation: result.orientation,
      });
      if (destroyed) return { ok: false, error: 'removed' };
      if (!strip.ok || !strip.bytes) return fail(failureMessage(strip), focus);
      const mimeType = strip.mimeType ?? 'application/octet-stream';
      const fileName = cleanFileName(name, strip.mimeType ?? 'image/jpeg');
      cleaned = {
        blob: new Blob([/** @type {BlobPart} */ (strip.bytes)], { type: mimeType }),
        fileName,
        verified: verify?.clean === true,
        options,
      };
      const panel = renderCleanDone(doc, {
        strip,
        verify,
        before: report,
        fileName,
        onDownload: () => card.download?.(),
        anatomyBefore: anatomy,
        anatomyAfter: anatomyAfter ?? null,
        severities,
      });
      setState('done');
      showPanel(panel, focus);
      updateStale();
      return { ok: true };
    } catch {
      if (destroyed) return { ok: false, error: 'removed' };
      return fail(GENERIC_FAILURE, focus);
    }
  };

  /** @type {Card} */
  const card = {
    element,
    name,
    size,
    result,
    report,
    canClean,
    get state() {
      return state;
    },
    get cleaned() {
      return cleaned;
    },
    get isStale() {
      return !!staleNotice;
    },
    clean({ focus = true } = {}) {
      if (!canClean || destroyed) return Promise.resolve({ ok: false, error: 'Cannot be cleaned' });
      if (!running) running = runClean(focus).finally(() => (running = null));
      return running;
    },
    download() {
      if (cleaned) downloadBlob(cleaned.blob, cleaned.fileName, { urls, doc });
    },
    setCurrentOptions(options) {
      currentOptions = options;
      updateStale();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cleaned = null;
      for (const cleanup of cleanups) cleanup();
    },
  };
  cleanButton.addEventListener('click', () => card.clean());
  remove.addEventListener('click', () => onRemove?.(card));
  return card;
}

/**
 * A card for a file that was not read at all (too big, could not be opened).
 *
 * @param {object} input
 * @param {string} input.name
 * @param {string} input.message
 * @param {(card: Card) => void} [input.onRemove]
 * @param {Document} [input.doc]
 * @returns {Card}
 */
export function createErrorCard({ name, message, onRemove, doc = document }) {
  const element = el(doc, 'article', undefined, 'card level-none');
  element.setAttribute('aria-label', name);
  const title = el(doc, 'h2', name, 'card-title');
  title.title = name;
  const actions = el(doc, 'div', undefined, 'card-actions');
  const remove = button(doc, 'Remove', 'button button-ghost remove-button', 'x');
  remove.setAttribute('aria-label', `Remove ${name}`);
  actions.append(el(doc, 'span', undefined, 'actions-spacer'), remove);
  element.append(title, withIcon(doc, 'p', 'circle-x', message, 'message error'), actions);
  /** @type {Card} */
  const card = {
    element,
    name,
    result: null,
    report: null,
    canClean: false,
    state: 'idle',
    cleaned: null,
    destroy() {},
  };
  remove.addEventListener('click', () => onRemove?.(card));
  return card;
}
