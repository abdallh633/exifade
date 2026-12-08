/**
 * Every field, grouped by category (the engine's group order), with friendly names,
 * units and a search box. Collapsed behind an "All N fields" button.
 */

import { withUnit } from '../core/format.js';
import { button, el, iconEl, linkDisclosure, setIconText, uniqueId } from './dom.js';
import { friendlyName } from './fieldNames.js';

/** The search box only appears when there are more fields than this. */
export const SEARCH_THRESHOLD = 20;
const TECHNICAL = 'technical';

/**
 * @param {Document} doc
 * @param {import('../core/reader.js').Field[]} fields
 * @param {string} caption  for screen readers
 * @returns {{ wrap: HTMLElement, rows: Array<{ row: HTMLElement, text: string }> }}
 */
function renderTable(doc, fields, caption) {
  // Wide values scroll inside this box instead of stretching the page on phones.
  const wrap = el(doc, 'div', undefined, 'table-scroll');
  const table = el(doc, 'table', undefined, 'field-table');
  const cap = el(doc, 'caption', caption, 'visually-hidden');
  const head = el(doc, 'thead');
  const headRow = el(doc, 'tr');
  for (const label of ['Field', 'Value']) {
    const th = el(doc, 'th', label);
    th.setAttribute('scope', 'col');
    headRow.append(th);
  }
  head.append(headRow);
  const body = el(doc, 'tbody');
  const rows = fields.map((field) => {
    const row = el(doc, 'tr');
    row.dataset.key = field.key;
    const name = friendlyName(field.key);
    const nameCell = el(doc, 'th');
    nameCell.setAttribute('scope', 'row');
    nameCell.append(el(doc, 'span', name, 'field-name'));
    const keyText = field.rawKey && field.rawKey !== field.key ? field.rawKey : field.key;
    const key = el(doc, 'span', keyText, 'field-key');
    key.title = `Source: ${field.source}`;
    nameCell.append(key);
    const value = withUnit(field.key, field.display || '');
    const valueCell = el(
      doc,
      'td',
      value || '(empty)',
      value ? 'field-value' : 'field-value empty',
    );
    row.append(nameCell, valueCell);
    body.append(row);
    return { row, text: `${name}\n${field.key}\n${field.rawKey}\n${value}`.toLowerCase() };
  });
  table.append(cap, head, body);
  wrap.append(table);
  return { wrap, rows };
}

/**
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/risk.js').RiskReport} input.report
 * @param {Record<string, {label: string, icon: string}>} input.categories  rules.categories
 * @param {string[]} [input.containers]  metadata block labels, shown under the table
 * @returns {{ button: HTMLButtonElement, panel: HTMLElement, count: number }}
 */
export function createMetadataTable({ doc, report, categories, containers = [] }) {
  const groups = Object.entries(report.groups ?? {});
  const count = groups.reduce((sum, [, fields]) => sum + fields.length, 0);

  const trigger = button(doc, `▾ All ${count} fields`, 'action-button fields-button');
  const panel = el(doc, 'div', undefined, 'metadata-table');

  /** @type {Array<{ group: HTMLElement, rows: Array<{ row: HTMLElement, text: string }> }>} */
  const sections = [];
  /** @type {HTMLDetailsElement|null} */
  let technicalDetails = null;

  for (const [name, fields] of groups) {
    if (!fields.length) continue;
    if (name === TECHNICAL) {
      technicalDetails = /** @type {HTMLDetailsElement} */ (
        el(doc, 'details', undefined, 'field-group technical')
      );
      const label = `Technical details (${fields.length})`;
      technicalDetails.append(el(doc, 'summary', label));
      const { wrap, rows } = renderTable(doc, fields, label);
      technicalDetails.append(wrap);
      sections.push({ group: technicalDetails, rows });
      continue;
    }
    const category = categories[name];
    const group = el(doc, 'section', undefined, 'field-group');
    group.dataset.group = name;
    const headingId = uniqueId('group');
    const heading = category
      ? iconEl(doc, 'h3', `${category.icon} ${category.label}`)
      : el(doc, 'h3', name);
    heading.id = headingId;
    group.setAttribute('aria-labelledby', headingId);
    const { wrap, rows } = renderTable(doc, fields, heading.textContent ?? name);
    group.append(heading, wrap);
    sections.push({ group, rows });
  }
  // Technical always sits last, whatever order the groups came in.
  const ordered = [
    ...sections.filter((s) => s.group !== technicalDetails),
    ...sections.filter((s) => s.group === technicalDetails),
  ];

  const empty = el(doc, 'p', 'No fields match', 'hint no-match');
  empty.hidden = true;

  if (count > SEARCH_THRESHOLD) {
    const searchId = uniqueId('search');
    const label = el(doc, 'label', 'Search fields', 'visually-hidden');
    label.setAttribute('for', searchId);
    const input = /** @type {HTMLInputElement} */ (el(doc, 'input', undefined, 'field-search'));
    input.type = 'search';
    input.id = searchId;
    input.placeholder = 'Search fields…';
    input.autocomplete = 'off';
    input.addEventListener('input', () => applyFilter(input.value));
    panel.append(label, input);
  }

  for (const { group } of ordered) panel.append(group);
  panel.append(empty);
  if (containers.length) {
    panel.append(el(doc, 'p', `Metadata blocks: ${containers.join(', ')}`, 'hint blocks'));
  }

  /** @param {string} query */
  function applyFilter(query) {
    const q = query.trim().toLowerCase();
    let shown = 0;
    for (const { group, rows } of ordered) {
      let visible = 0;
      for (const { row, text } of rows) {
        const match = !q || text.includes(q);
        row.hidden = !match;
        if (match) visible += 1;
      }
      group.hidden = visible === 0;
      shown += visible;
    }
    // Open the technical section while searching, so matches inside it are visible.
    if (technicalDetails) technicalDetails.open = !!q && !technicalDetails.hidden;
    empty.hidden = shown > 0;
  }

  // Focusable, so opening the table can move keyboard focus into it.
  panel.tabIndex = -1;
  let ready = false;
  linkDisclosure(trigger, panel, false, (open) => {
    setIconText(trigger, `${open ? '▴ Hide' : '▾ All'} ${count} fields`);
    if (open && ready) {
      /** @type {HTMLElement} */ (panel.querySelector('.field-search') ?? panel).focus();
    }
  });
  ready = true;
  return { button: trigger, panel, count };
}
