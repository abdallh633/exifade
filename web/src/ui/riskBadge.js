/**
 * The risk badge: level in big letters plus the score. The level is always written
 * out, so the colour is never the only signal.
 */

import { el } from './dom.js';

/** Badge text for files that could not be assessed. */
const NOT_ASSESSABLE = {
  unsupported: 'Not an image',
  corrupt: 'Unreadable',
};

/**
 * @param {Document} doc
 * @param {import('../core/risk.js').RiskReport} report
 * @param {'unsupported'|'corrupt'|null} [error]  the reader's error, for non-assessable files
 * @returns {HTMLElement}
 */
export function renderRiskBadge(doc, report, error = null) {
  if (!report.assessable) {
    const text = NOT_ASSESSABLE[error ?? 'unsupported'] ?? NOT_ASSESSABLE.unsupported;
    const badge = el(doc, 'div', undefined, 'risk-badge level-none');
    badge.append(el(doc, 'span', text, 'risk-level'));
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', text);
    return badge;
  }
  const level = report.level ?? 'low';
  const badge = el(doc, 'div', undefined, `risk-badge level-${level}`);
  badge.append(
    el(doc, 'span', level.toUpperCase(), 'risk-level'),
    el(doc, 'span', `${report.score}/100`, 'risk-score'),
  );
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', `Privacy risk ${level}, score ${report.score} out of 100`);
  return badge;
}

/**
 * A small inline badge (used in the summary bar).
 * @param {Document} doc
 * @param {string} level
 * @returns {HTMLElement}
 */
export function renderLevelChip(doc, level) {
  const chip = el(doc, 'span', level.toUpperCase(), `level-chip level-${level}`);
  chip.title = `Highest risk: ${level}`;
  return chip;
}
