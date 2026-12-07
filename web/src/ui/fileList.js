/**
 * Renders one card per file from a MetadataResult and its RiskReport.
 *
 * All text from the file goes through textContent, never innerHTML: metadata is
 * attacker-controlled and could contain HTML.
 */

import { formatSize } from '../core/format.js';

export { formatSize };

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

const TYPE_NAMES = {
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
 * @param {Document} doc
 * @param {string} tag
 * @param {string} [text]
 * @param {string} [className]
 */
function el(doc, tag, text, className) {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/**
 * Level badge and findings list.
 * @param {Document} doc
 * @param {import('../core/risk.js').RiskReport} report
 */
function renderRisk(doc, report) {
  const wrap = el(doc, 'section', undefined, 'risk');
  const level = report.level ?? 'low';
  const badge = el(
    doc,
    'p',
    `${level.toUpperCase()} · ${report.score}/100`,
    `risk-badge level-${level}`,
  );
  badge.setAttribute('aria-label', `Privacy risk ${level}, score ${report.score} out of 100`);
  wrap.append(badge);

  if (!report.findings.length) {
    wrap.append(el(doc, 'p', '✅ No hidden personal data found', 'message ok'));
    return wrap;
  }

  const list = el(doc, 'ul', undefined, 'findings');
  for (const finding of report.findings) {
    const item = el(doc, 'li', undefined, `finding severity-${finding.severity}`);
    const head = el(doc, 'p', undefined, 'finding-title');
    head.append(
      el(doc, 'span', `${finding.icon} `, 'finding-icon'),
      el(doc, 'strong', finding.title),
    );
    if (finding.evidence)
      head.append(el(doc, 'span', ` · ${finding.evidence}`, 'finding-evidence'));
    item.append(
      head,
      el(doc, 'p', finding.explanation, 'finding-explanation'),
      el(doc, 'p', finding.advice, 'finding-advice'),
    );
    list.append(item);
  }
  wrap.append(list);
  return wrap;
}

/**
 * @param {Document} doc
 * @param {import('../core/reader.js').Field[]} fields
 */
function renderFieldList(doc, fields) {
  const list = doc.createElement('dl');
  for (const field of fields) {
    const term = el(doc, 'dt', field.key);
    term.title =
      field.rawKey !== field.key
        ? `Stored as ${field.rawKey} (${field.source})`
        : `Source: ${field.source}`;
    list.append(term, el(doc, 'dd', field.display || '(empty)'));
  }
  return list;
}

/**
 * Fields by category (from rules.json), with technical fields collapsed.
 * @param {Document} doc
 * @param {import('../core/risk.js').RiskReport} report
 * @param {Record<string, {label: string, icon: string}>} categories
 */
function renderGroups(doc, report, categories) {
  const wrap = el(doc, 'div', undefined, 'field-groups');
  for (const [name, fields] of Object.entries(report.groups)) {
    if (name === 'technical' || !fields.length) continue;
    const category = categories[name];
    const group = el(doc, 'section', undefined, 'field-group');
    group.append(el(doc, 'h3', category ? `${category.icon} ${category.label}` : name));
    group.append(renderFieldList(doc, fields));
    wrap.append(group);
  }
  const technical = report.groups.technical ?? [];
  if (technical.length) {
    const details = el(doc, 'details', undefined, 'field-group technical');
    details.append(el(doc, 'summary', `Technical details (${technical.length})`));
    details.append(renderFieldList(doc, technical));
    wrap.append(details);
  }
  return wrap;
}

/**
 * Render a result card for one file.
 *
 * @param {object} input
 * @param {string} input.name
 * @param {number} input.size
 * @param {import('../core/reader.js').MetadataResult} input.result
 * @param {import('../core/risk.js').RiskReport} input.report
 * @param {Record<string, {label: string, icon: string}>} input.categories  rules.categories
 * @param {Document} [input.doc]
 * @returns {HTMLElement}
 */
export function renderFileCard({ name, size, result, report, categories, doc = document }) {
  const card = el(doc, 'article', undefined, 'card');
  card.append(el(doc, 'h2', name, 'card-title'));

  const typeName = TYPE_NAMES[/** @type {keyof typeof TYPE_NAMES} */ (result.type)] ?? result.type;
  const meta = [typeName, formatSize(size)];
  const mismatch = extensionMismatch(name, result.type);
  if (mismatch) meta.push(mismatch);
  card.append(el(doc, 'p', meta.join(' · '), 'card-meta'));

  if (result.error === 'unsupported') {
    card.append(
      el(
        doc,
        'p',
        "This doesn't look like an image MetaScrub can read. Try a JPEG, PNG, WebP or HEIC photo.",
        'message error',
      ),
    );
    return card;
  }
  if (result.error === 'corrupt') {
    card.append(
      el(doc, 'p', 'This file is damaged and no metadata could be read from it.', 'message error'),
    );
  }

  if (report.assessable) card.append(renderRisk(doc, report));

  if (result.malformed && !result.error) {
    card.append(
      el(
        doc,
        'p',
        '⚠️ Damaged file: some parts could not be read, so there may be more hidden data.',
        'message warning',
      ),
    );
  }
  if (result.containers.length) {
    card.append(el(doc, 'p', `Metadata blocks: ${result.containers.join(', ')}`, 'card-meta'));
  }

  if (result.fields.length) card.append(renderGroups(doc, report, categories));

  if (result.notes.length) {
    const details = el(doc, 'details', undefined, 'notes');
    details.append(el(doc, 'summary', 'Reader notes'));
    const list = doc.createElement('ul');
    for (const note of result.notes) list.append(el(doc, 'li', note));
    details.append(list);
    card.append(details);
  }
  return card;
}

/**
 * A card for a file that was not read at all (too big, could not be opened).
 *
 * @param {object} input
 * @param {string} input.name
 * @param {string} input.message
 * @param {Document} [input.doc]
 * @returns {HTMLElement}
 */
export function renderErrorCard({ name, message, doc = document }) {
  const card = el(doc, 'article', undefined, 'card');
  card.append(el(doc, 'h2', name, 'card-title'), el(doc, 'p', message, 'message error'));
  return card;
}
