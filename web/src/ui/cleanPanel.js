/**
 * The result of cleaning one file: a compact verification line, the before/after anatomy
 * bars, what was removed and what was kept on purpose, the size change, the method,
 * before/after risk and the Download button. Or, when cleaning failed, a plain message
 * and "Try again".
 *
 * Only says "clean" when verifyClean() said `clean === true`.
 */

import { formatSize } from '../core/format.js';
import { DECODE_ERROR_MESSAGE } from '../core/strip/canvas.js';
import { createAnatomyComparison } from './anatomyBar.js';
import { button, el, withIcon } from './dom.js';
import { icon } from './icons.js';
import { renderLevelChip } from './riskBadge.js';

export const VERIFIED_TEXT = 'Verified clean: no personal data left';
export const NOT_VERIFIED_TEXT = 'Some data could not be removed';
export const LOSSLESS_TEXT = 'Lossless: image data unchanged';
export const REENCODED_TEXT = 'Re-encoded: the image was redrawn';
export const SALVAGED_TEXT = 'Lossless, from a damaged file';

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
  const line = el(doc, 'p', undefined, 'verify-line');
  line.append(
    icon(doc, ok ? 'circle-check' : 'triangle-exclamation'),
    el(doc, 'span', ok ? VERIFIED_TEXT : NOT_VERIFIED_TEXT, 'verify-text'),
  );
  badge.append(line);
  if (!ok) {
    const left = el(doc, 'ul', undefined, 'remaining');
    for (const finding of verify?.remainingFindings ?? []) {
      left.append(el(doc, 'li', finding.title));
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
  const row = el(doc, 'span', undefined, 'before-after');
  if (before?.assessable) {
    row.append(
      renderLevelChip(doc, before.level ?? 'low'),
      el(doc, 'span', ` ${before.score} → `, 'mono'),
    );
  }
  if (verify) {
    // Verified with a score of 0: say "Clean", not "Low".
    const after = verify.clean === true && verify.score === 0 ? 'clean' : (verify.level ?? 'low');
    row.append(renderLevelChip(doc, after), el(doc, 'span', ` ${verify.score}`, 'mono'));
  }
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
 * @param {import('../core/anatomy.js').Anatomy|null} [input.anatomyBefore]
 * @param {import('../core/anatomy.js').Anatomy|null} [input.anatomyAfter]
 * @param {Partial<Record<string, import('../core/risk.js').Severity>>} [input.severities]
 * @returns {{ element: HTMLElement, heading: HTMLElement, downloadButton: HTMLButtonElement }}
 */
export function renderCleanDone(
  doc,
  { strip, verify, before, fileName, onDownload, anatomyBefore, anatomyAfter, severities },
) {
  const element = el(doc, 'section', undefined, 'clean-result done');
  const h = heading(doc, 'Cleaning result');
  element.setAttribute('aria-label', 'Cleaning result');
  element.append(h, verifyBadge(doc, verify));

  if (anatomyBefore && anatomyAfter) {
    element.append(
      createAnatomyComparison({
        doc,
        before: anatomyBefore,
        after: anatomyAfter,
        removed: strip.removed,
        severities,
      }),
    );
  }

  const removedItems = strip.removed.map((item) => {
    const li = el(doc, 'li');
    li.append(
      el(doc, 'span', item.description, 'item-text'),
      el(doc, 'span', formatSize(item.bytes), 'item-size mono'),
    );
    li.title = displayLabel(item.label);
    return li;
  });
  if (!removedItems.length)
    removedItems.push(el(doc, 'li', 'Nothing: this file had no metadata to remove.'));
  const lists = el(doc, 'div', undefined, 'clean-lists');
  lists.append(list(doc, 'Removed', removedItems, 'removed-list'));

  /** @type {Map<string, string>} */
  const kept = new Map();
  for (const item of [...strip.kept, ...(verify?.keptOnPurpose ?? [])]) {
    if (!kept.has(item.label)) kept.set(item.label, item.reason);
  }
  if (kept.size) {
    const items = [...kept].map(([label, reason]) => {
      const li = el(doc, 'li', reason);
      li.title = displayLabel(label);
      return li;
    });
    lists.append(list(doc, 'Kept on purpose', items, 'kept-list'));
  }
  element.append(lists);

  const facts = el(doc, 'dl', undefined, 'clean-facts');
  const fact = (/** @type {string} */ term, /** @type {Node} */ value) => {
    const row = el(doc, 'div');
    const dd = el(doc, 'dd');
    dd.append(value);
    row.append(el(doc, 'dt', term), dd);
    facts.append(row);
  };
  fact(
    'Size',
    el(doc, 'span', sizeChangeText(strip.originalSize, strip.cleanedSize), 'size-change mono'),
  );
  const method = METHOD_TEXT[strip.method] ?? REENCODED_TEXT;
  fact('Method', el(doc, 'span', method, `method method-${strip.method}`));
  fact('Risk', beforeAfter(doc, before, verify));
  element.append(facts);

  for (const warning of strip.warnings) {
    element.append(withIcon(doc, 'p', 'triangle-exclamation', warning, 'message warning'));
  }

  const actions = el(doc, 'div', undefined, 'clean-actions');
  const download = button(doc, 'Download', 'button button-primary download-button', 'download');
  download.setAttribute('aria-label', `Download ${fileName}`);
  download.addEventListener('click', () => onDownload());
  actions.append(download, el(doc, 'span', fileName, 'download-name mono'));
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
  const retry = button(
    doc,
    'Try again',
    'button button-secondary button-sm retry-button',
    'rotate-ccw',
  );
  retry.addEventListener('click', () => onRetry());
  element.append(h, withIcon(doc, 'p', 'circle-x', message, 'message error'), retry);
  return { element, heading: h, retryButton: retry };
}
