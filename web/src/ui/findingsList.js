/**
 * The findings, most serious first (the engine's order). Each row expands to show the
 * explanation and the advice; the first one starts open.
 */

import { button, el, iconEl, linkDisclosure } from './dom.js';
import { createThumbnailPreview } from './thumbnailPreview.js';

export const NO_FINDINGS_TEXT = '✅ No hidden personal data found in this photo';

/**
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/risk.js').RiskReport} input.report
 * @param {import('../core/reader.js').MetadataResult} input.result
 * @param {import('./dom.js').UrlTracker} input.urls
 * @returns {HTMLElement}
 */
export function renderFindings({ doc, report, result, urls }) {
  if (!report.findings.length) return iconEl(doc, 'p', NO_FINDINGS_TEXT, 'message ok');

  const list = el(doc, 'ul', undefined, 'findings');
  report.findings.forEach((finding, index) => {
    const item = el(doc, 'li', undefined, `finding severity-${finding.severity}`);
    item.dataset.id = finding.id;

    const row = el(doc, 'div', undefined, 'finding-row');
    const toggle = button(doc, undefined, 'finding-toggle');
    const title = el(doc, 'span', finding.title, 'finding-title');
    const icon = el(doc, 'span', finding.icon, 'finding-icon');
    icon.setAttribute('aria-hidden', 'true');
    toggle.append(icon, title);
    if (finding.evidence) toggle.append(el(doc, 'span', finding.evidence, 'finding-evidence'));
    const arrow = el(doc, 'span', '▸', 'finding-arrow');
    arrow.setAttribute('aria-hidden', 'true');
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
