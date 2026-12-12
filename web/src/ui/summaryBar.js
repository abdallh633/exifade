/**
 * Totals for all loaded files, plus "Clear all". Shown when 2 or more files are loaded.
 */

import { SEVERITIES } from '../core/risk.js';
import { button, el } from './dom.js';
import { renderLevelChip } from './riskBadge.js';

/**
 * Count what the loaded files reveal.
 * @param {Array<{ result: import('../core/reader.js').MetadataResult|null, report: import('../core/risk.js').RiskReport|null }>} entries
 */
export function summarize(entries) {
  let location = 0;
  let serial = 0;
  let hidden = 0;
  /** @type {string|null} */
  let highest = null;
  for (const { report } of entries) {
    if (!report?.assessable) continue;
    const ids = new Set(report.findings.map((f) => f.id));
    if (report.findings.some((f) => f.category === 'location')) location += 1;
    if (ids.has('device-serial')) serial += 1;
    if (ids.has('embedded-thumbnail') || ids.has('hidden-trailer')) hidden += 1;
    const level = report.level ?? 'low';
    if (highest === null || SEVERITIES.indexOf(level) > SEVERITIES.indexOf(highest)) {
      highest = level;
    }
  }
  return { photos: entries.length, location, serial, hidden, highest };
}

/**
 * "3 photos · 2 reveal a location · 1 has hidden data" (zero parts left out).
 * @param {ReturnType<typeof summarize>} s
 */
export function summaryText(s) {
  const one = (/** @type {number} */ n) => n === 1;
  const parts = [`${s.photos} ${one(s.photos) ? 'photo' : 'photos'}`];
  if (s.location) parts.push(`${s.location} ${one(s.location) ? 'reveals' : 'reveal'} a location`);
  if (s.serial) {
    parts.push(`${s.serial} ${one(s.serial) ? 'has a serial number' : 'have serial numbers'}`);
  }
  if (s.hidden) parts.push(`${s.hidden} ${one(s.hidden) ? 'has' : 'have'} hidden data`);
  return parts.join(' · ');
}

/**
 * @param {object} input
 * @param {() => void} input.onClearAll
 * @param {HTMLElement} [input.extra]  more controls (the batch bar), shown on their own row
 * @param {Document} [input.doc]
 */
export function createSummaryBar({ onClearAll, extra, doc = document }) {
  const element = el(doc, 'section', undefined, 'summary-bar');
  element.setAttribute('aria-label', 'Summary of all photos');
  element.hidden = true;
  const text = el(doc, 'p', '', 'summary-text');
  // The live region sits outside the bar: the bar is hidden until there are 2 photos, and
  // a region that appears together with its text is often not announced. So it exists
  // (empty) from page load, and main.js puts it in the page right away.
  const live = el(doc, 'p', '', 'visually-hidden summary-live');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const chipSlot = el(doc, 'span', undefined, 'summary-level');
  const clear = button(doc, 'Clear all', 'button button-ghost button-sm clear-all', 'x');
  clear.addEventListener('click', () => onClearAll());
  element.append(chipSlot, text, clear);
  if (extra) element.append(extra);

  return {
    element,
    live,
    /** @param {Parameters<typeof summarize>[0]} entries */
    update(entries) {
      const s = summarize(entries);
      element.hidden = s.photos < 2;
      text.textContent = s.photos < 2 ? '' : summaryText(s);
      if (live.textContent !== text.textContent) live.textContent = text.textContent;
      chipSlot.replaceChildren(
        ...(s.highest && s.photos >= 2 ? [renderLevelChip(doc, s.highest)] : []),
      );
    },
  };
}
