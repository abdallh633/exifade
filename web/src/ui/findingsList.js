/**
 * The findings, most serious first (the engine's order): a list with dividers, each row a
 * severity icon, the title and the evidence in monospace. A row expands to show the
 * explanation and the advice; the first one starts open.
 */

import { button, el, linkDisclosure, withIcon } from './dom.js';
import { SEVERITY_ICONS, icon } from './icons.js';
import { createThumbnailPreview } from './thumbnailPreview.js';

export const NO_FINDINGS_TEXT = 'No hidden personal data found in this photo';

/**
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/risk.js').RiskReport} input.report
 * @param {import('../core/reader.js').MetadataResult} input.result
 * @param {import('./dom.js').UrlTracker} input.urls
 * @returns {HTMLElement}
 */
export function renderFindings({ doc, report, result, urls }) {
  if (!report.findings.length) {
    return withIcon(doc, 'p', 'circle-check', NO_FINDINGS_TEXT, 'message ok');
  }

  const list = el(doc, 'ul', undefined, 'findings');
  list.setAttribute('aria-label', 'Findings');
  report.findings.forEach((finding, index) => {
    const item = el(doc, 'li', undefined, `finding severity-${finding.severity}`);
    item.dataset.id = finding.id;

    const row = el(doc, 'div', undefined, 'finding-row');
    const toggle = button(doc, undefined, 'finding-toggle');
    const severity = el(doc, 'span', undefined, `finding-icon level-${finding.severity}`);
    severity.append(icon(doc, SEVERITY_ICONS[finding.severity] ?? 'info'));
    // The level in words for screen readers (the icon's colour and shape are only visual).
    severity.append(el(doc, 'span', `${finding.severity}: `, 'visually-hidden'));
    toggle.append(severity, el(doc, 'span', finding.title, 'finding-title'));
    if (finding.evidence) toggle.append(el(doc, 'span', finding.evidence, 'finding-evidence'));
    const arrow = el(doc, 'span', undefined, 'finding-arrow');
    arrow.append(icon(doc, 'chevron-down'));
    toggle.append(arrow);
    row.append(toggle);

    const details = el(doc, 'div', undefined, 'finding-details');
    details.append(
      el(doc, 'p', finding.explanation, 'finding-explanation'),
      el(doc, 'p', finding.advice, 'finding-advice'),
    );
    linkDisclosure(toggle, details, index === 0);
    item.append(row, details);

    // A [View] button sits next to (not inside) the toggle: nested buttons aren't allowed.
    if (finding.id === 'embedded-thumbnail') {
      const preview = createThumbnailPreview({ doc, data: result.thumbnailData ?? null, urls });
      row.append(preview.button);
      item.append(preview.panel);
    }
    list.append(item);
  });
  return list;
}
