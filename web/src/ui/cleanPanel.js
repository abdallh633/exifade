/**
 * The result of cleaning one file: the verification badge, what was removed, what was
 * kept on purpose, the size change, the method, before/after risk and the Download
 * button. Or, when cleaning failed, a friendly message and "Try again".
 *
 * Only says "clean" when verifyClean() said `clean === true`.
 */

import { formatSize } from '../core/format.js';
import { DECODE_ERROR_MESSAGE } from '../core/strip/canvas.js';
import { button, el, iconEl } from './dom.js';
import { renderLevelChip } from './riskBadge.js';

export const VERIFIED_TEXT = '✅ Verified clean: no personal data left';
export const NOT_VERIFIED_TEXT = '⚠️ Some data could not be removed';
export const LOSSLESS_TEXT = 'Lossless ✓ (image data untouched)';
export const REENCODED_TEXT = 'Re-encoded ⚠️';
export const SALVAGED_TEXT = 'Lossless (file was damaged) ⚠️';

/** @type {Record<string, string>} */
const METHOD_TEXT = {
  lossless: LOSSLESS_TEXT,
  'lossless-partial': SALVAGED_TEXT,
  reencode: REENCODED_TEXT,
};
export const DAMAGED_MESSAGE = "This file is damaged and can't be cleaned safely.";
export const GENERIC_FAILURE = 'Something went wrong while cleaning this file.';

/** Labels like 'WEBP:XMP ' carry the FourCC's padding space; not for display. */
export const displayLabel = (/** @type {string} */ label) => String(label ?? '').trim();

/**
 * A friendly message for a failed clean.
 * @param {{ error?: string|null } | null | undefined} strip
 */
export function failureMessage(strip) {
  if (strip?.error === 'malformed') return DAMAGED_MESSAGE;
  if (strip?.error === 'unsupported') return DECODE_ERROR_MESSAGE;
  return GENERIC_FAILURE;
}

/**
 * `10.6 KB → 7.9 KB (−2.7 KB, −25%)`
 * @param {number} before
 * @param {number} after
 */
export function sizeChangeText(before, after) {
  const head = `${formatSize(before)} → ${formatSize(after)}`;
  const diff = after - before;
  if (diff === 0) return `${head} (no change)`;
  const sign = diff < 0 ? '−' : '+';
  const percent = before > 0 ? Math.round((Math.abs(diff) / before) * 100) : 0;
  // A few KB off a 14 MB photo rounds to 0%: say "<1%" instead of "−0%".
  const share = percent === 0 ? '<1%' : `${sign}${percent}%`;
  return `${head} (${sign}${formatSize(Math.abs(diff))}, ${share})`;
}

/**
 * The heading every result panel starts with; focus moves here after cleaning.
 * @param {Document} doc
 * @param {string} text
 */
function heading(doc, text) {
  const h = el(doc, 'h3', text, 'clean-heading');
  h.tabIndex = -1;
  return h;
}

/**
 * @param {Document} doc
 * @param {string} title
 * @param {HTMLElement[]} items
 * @param {string} className
 */
function list(doc, title, items, className) {
  const box = el(doc, 'div', undefined, className);
  box.append(el(doc, 'h4', title, 'clean-subheading'));
  const ul = el(doc, 'ul');
  ul.append(...items);
  box.append(ul);
  return box;
}

/**
 * @param {Document} doc
 * @param {import('../core/verify.js').VerifyResult|null} verify
 */
function verifyBadge(doc, verify) {
  const ok = verify?.clean === true;
  const badge = el(doc, 'div', undefined, `verify-badge ${ok ? 'verified' : 'not-verified'}`);
  badge.setAttribute('role', 'status');
  badge.append(iconEl(doc, 'p', ok ? VERIFIED_TEXT : NOT_VERIFIED_TEXT, 'verify-text'));
  if (!ok) {
    const left = el(doc, 'ul', undefined, 'remaining');
    for (const finding of verify?.remainingFindings ?? []) {
      left.append(iconEl(doc, 'li', `${finding.icon ?? ''} ${finding.title}`.trim()));
    }
    for (const label of verify?.unexpectedContainers ?? []) {
      left.append(el(doc, 'li', `Metadata block still present: ${displayLabel(label)}`));
    }
    if (verify?.trailer) left.append(el(doc, 'li', 'Hidden data after the end of the image'));
    if (!verify) left.append(el(doc, 'li', 'The cleaned file could not be checked'));
    else if (!verify.readable)
      left.append(el(doc, 'li', 'The cleaned file could not be read back'));
    if (left.childElementCount) badge.append(left);
  }
  return badge;
}

/**
 * @param {Document} doc
 * @param {import('../core/risk.js').RiskReport|null} before
 * @param {import('../core/verify.js').VerifyResult|null} verify
 */
function beforeAfter(doc, before, verify) {
  const row = el(doc, 'p', undefined, 'before-after');
  row.append(el(doc, 'span', 'Risk: ', 'muted'));
  if (before?.assessable) {
    row.append(renderLevelChip(doc, before.level ?? 'low'), ` ${before.score} → `);
  }
  if (verify) row.append(renderLevelChip(doc, verify.level ?? 'low'), ` ${verify.score}`);
  return row;
}

/**
 * The "done" panel.
 * @param {Document} doc
 * @param {object} input
 * @param {import('../core/strip/index.js').StripResult} input.strip
 * @param {import('../core/verify.js').VerifyResult|null} input.verify
 * @param {import('../core/risk.js').RiskReport|null} input.before  the original file's report
 * @param {string} input.fileName  the download name
 * @param {() => void} input.onDownload
 * @returns {{ element: HTMLElement, heading: HTMLElement, downloadButton: HTMLButtonElement }}
 */
export function renderCleanDone(doc, { strip, verify, before, fileName, onDownload }) {
  const element = el(doc, 'section', undefined, 'clean-result done');
  const h = heading(doc, 'Cleaning result');
  element.setAttribute('aria-label', 'Cleaning result');
  element.append(h, verifyBadge(doc, verify));

  const removedItems = strip.removed.map((item) => {
    const li = el(doc, 'li', `${item.description} · ${formatSize(item.bytes)}`);
    li.title = displayLabel(item.label);
    return li;
  });
  if (!removedItems.length)
    removedItems.push(el(doc, 'li', 'Nothing: this file had no metadata to remove.'));
  element.append(list(doc, 'Removed', removedItems, 'removed-list'));

  /** @type {Map<string, string>} */
  const kept = new Map();
  for (const item of [...strip.kept, ...(verify?.keptOnPurpose ?? [])]) {
    if (!kept.has(item.label)) kept.set(item.label, item.reason);
  }
  if (kept.size) {
    const items = [...kept].map(([label, reason]) => {
      const li = el(doc, 'li');
      const icon = el(doc, 'span', 'ⓘ ', 'info-icon');
      icon.setAttribute('aria-hidden', 'true');
      li.append(icon, reason);
      li.title = displayLabel(label);
      return li;
    });
    element.append(list(doc, 'Kept on purpose', items, 'kept-list muted'));
  }

  const facts = el(doc, 'dl', undefined, 'clean-facts');
  const fact = (/** @type {string} */ term, /** @type {string} */ value, cls = '') => {
    facts.append(el(doc, 'dt', term), iconEl(doc, 'dd', value, cls));
  };
  fact('Size', sizeChangeText(strip.originalSize, strip.cleanedSize), 'size-change');
  fact('Method', METHOD_TEXT[strip.method] ?? REENCODED_TEXT, `method method-${strip.method}`);
  element.append(facts);

  for (const warning of strip.warnings) element.append(el(doc, 'p', warning, 'message warning'));

  element.append(beforeAfter(doc, before, verify));

  const actions = el(doc, 'div', undefined, 'clean-actions');
  const download = button(doc, '⬇ Download', 'action-button primary download-button');
  download.setAttribute('aria-label', `Download ${fileName}`);
  download.addEventListener('click', () => onDownload());
  actions.append(download, el(doc, 'span', fileName, 'download-name'));
  element.append(actions);
  return { element, heading: h, downloadButton: download };
}

/**
 * The "failed" panel.
 * @param {Document} doc
 * @param {object} input
 * @param {string} input.message
 * @param {() => void} input.onRetry
 * @returns {{ element: HTMLElement, heading: HTMLElement, retryButton: HTMLButtonElement }}
 */
export function renderCleanFailed(doc, { message, onRetry }) {
  const element = el(doc, 'section', undefined, 'clean-result failed');
  element.setAttribute('aria-label', 'Cleaning result');
  const h = heading(doc, 'Could not clean this file');
  const retry = button(doc, 'Try again', 'action-button retry-button');
  retry.addEventListener('click', () => onRetry());
  element.append(h, el(doc, 'p', message, 'message error'), retry);
  return { element, heading: h, retryButton: retry };
}
