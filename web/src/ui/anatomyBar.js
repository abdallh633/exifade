/**
 * The file anatomy bar: what a file is made of, drawn to scale (core/anatomy.js builds
 * the data). Image data and the file's structure are neutral; metadata blocks take the
 * colour of their worst finding. Each segment can be focused or hovered to show its name
 * and size, there is a legend with byte sizes, and a visually hidden table says the same
 * for screen readers. After cleaning, the "before" bar marks the removed parts and an
 * "after" bar is drawn below it at the same scale.
 */

import { BLOCK_NAMES, NEUTRAL_BLOCKS, segmentWidths } from '../core/anatomy.js';
import { formatSize } from '../core/format.js';
import { el, uniqueId } from './dom.js';

/** Smallest segment width, in percent of the bar, so tiny blocks can still be found. */
export const MIN_SEGMENT_PERCENT = 1.5;

const LEVEL_WORDS = { critical: 'critical', high: 'high', medium: 'medium', low: 'low' };

/**
 * @typedef {object} BarSegment
 * @property {import('../core/anatomy.js').BlockKind} block
 * @property {number} offset
 * @property {number} length
 * @property {string} name  display name
 * @property {import('../core/risk.js').Severity|null} severity
 * @property {boolean} removed
 * @property {number} width  percent of the bar
 */

/**
 * The data the bar draws: names, colours, widths and what was removed. Pure.
 * @param {import('../core/anatomy.js').Anatomy} anatomy
 * @param {object} [input]
 * @param {Partial<Record<string, import('../core/risk.js').Severity>>} [input.severities]
 * @param {Set<string>} [input.removedLabels]  walker labels the cleaner removed
 * @returns {BarSegment[]}
 */
export function barSegments(anatomy, { severities = {}, removedLabels } = {}) {
  const widths = segmentWidths(
    anatomy.segments.map((s) => s.length),
    MIN_SEGMENT_PERCENT,
  );
  return anatomy.segments.map((segment, i) => ({
    block: segment.block,
    offset: segment.offset,
    length: segment.length,
    name: BLOCK_NAMES[segment.block] ?? segment.block,
    severity: NEUTRAL_BLOCKS.has(segment.block) ? null : (severities[segment.block] ?? null),
    removed:
      !!removedLabels &&
      !NEUTRAL_BLOCKS.has(segment.block) &&
      segment.labels.some((label) => removedLabels.has(label)),
    width: widths[i],
  }));
}

/**
 * Legend rows: one per block kind, in file order, with the total bytes of that kind.
 * @param {BarSegment[]} segments
 */
export function legendItems(segments) {
  /** @type {Map<string, {block: string, name: string, bytes: number, severity: string|null, removed: boolean}>} */
  const items = new Map();
  for (const s of segments) {
    const item = items.get(s.block);
    if (item) {
      item.bytes += s.length;
      item.removed = item.removed && s.removed;
    } else {
      items.set(s.block, {
        block: s.block,
        name: s.name,
        bytes: s.length,
        severity: s.severity,
        removed: s.removed,
      });
    }
  }
  return [...items.values()];
}

/**
 * The spoken description of one segment.
 * @param {BarSegment} s
 * @param {number} total
 */
export function segmentLabel(s, total) {
  const share = total > 0 ? (s.length / total) * 100 : 0;
  const percent = share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`;
  const parts = [s.name, formatSize(s.length), percent];
  if (s.severity) parts.push(`${LEVEL_WORDS[s.severity]} risk`);
  if (s.removed) parts.push('removed');
  return parts.join(', ');
}

/**
 * @param {Document} doc
 * @param {BarSegment[]} segments
 * @param {number} total
 * @param {string} caption
 */
function srTable(doc, segments, total, caption) {
  const table = el(doc, 'table', undefined, 'anatomy-table');
  table.append(el(doc, 'caption', caption));
  const head = el(doc, 'tr');
  for (const label of ['Part', 'Size', 'Share', 'Risk']) {
    const th = el(doc, 'th', label);
    th.setAttribute('scope', 'col');
    head.append(th);
  }
  const thead = el(doc, 'thead');
  thead.append(head);
  const body = el(doc, 'tbody');
  for (const s of segments) {
    const row = el(doc, 'tr');
    const name = el(doc, 'th', s.removed ? `${s.name} (removed)` : s.name);
    name.setAttribute('scope', 'row');
    const share = total > 0 ? (s.length / total) * 100 : 0;
    row.append(
      name,
      el(doc, 'td', formatSize(s.length)),
      el(doc, 'td', share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`),
      el(doc, 'td', s.severity ? LEVEL_WORDS[s.severity] : 'none'),
    );
    body.append(row);
  }
  table.append(thead, body);
  // Hidden by a wrapper: a table never gets narrower than its content, so the 1px box of
  // .visually-hidden on the table itself would still push the page wider on a phone.
  const wrap = el(doc, 'div', undefined, 'visually-hidden anatomy-table-wrap');
  wrap.append(table);
  return wrap;
}

/** @param {{block: string, severity: string|null, removed: boolean}} s */
const fillClass = (s) =>
  `seg-${s.block}${s.severity ? ` sev-${s.severity}` : ''}${s.removed ? ' is-removed' : ''}`;

/**
 * One bar with its tooltip, legend and screen-reader table.
 *
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/anatomy.js').Anatomy} input.anatomy
 * @param {string} input.label  e.g. "gps_full.jpg" or "Before cleaning"
 * @param {Partial<Record<string, import('../core/risk.js').Severity>>} [input.severities]
 * @param {Set<string>} [input.removedLabels]
 * @param {number} [input.scale]  bar width as a share of the full width (0–1), for "after"
 * @param {boolean} [input.legend]  show the legend (default true)
 * @returns {HTMLElement}
 */
export function createAnatomyBar({
  doc,
  anatomy,
  label,
  severities,
  removedLabels,
  scale = 1,
  legend = true,
}) {
  const segments = barSegments(anatomy, { severities, removedLabels });
  const root = el(doc, 'div', undefined, 'anatomy');
  const head = el(doc, 'div', undefined, 'anatomy-head');
  head.append(
    el(doc, 'span', label, 'anatomy-title'),
    el(doc, 'span', formatSize(anatomy.total), 'anatomy-total mono'),
  );

  const frame = el(doc, 'div', undefined, 'anatomy-frame');
  const track = el(doc, 'div', undefined, 'anatomy-track');
  const caption = `${label}: ${formatSize(anatomy.total)} in ${segments.length} ${segments.length === 1 ? 'part' : 'parts'}`;
  track.setAttribute('role', 'group');
  track.setAttribute('aria-label', caption);
  // Fractions of a percent: CSSOM, which the CSP allows (no inline style attributes).
  track.style.width = `${Math.max(0, Math.min(1, scale)) * 100}%`;

  const tooltip = el(doc, 'div', undefined, 'anatomy-tooltip');
  tooltip.setAttribute('aria-hidden', 'true');
  tooltip.hidden = true;
  const tipName = el(doc, 'span', '', 'tip-name');
  const tipSize = el(doc, 'span', '', 'tip-size mono');
  tooltip.append(tipName, tipSize);

  /** @type {HTMLElement|null} */
  let active = null;
  const show = (/** @type {HTMLElement} */ node, /** @type {BarSegment} */ s) => {
    active = node;
    tipName.textContent = s.removed ? `${s.name} (removed)` : s.name;
    tipSize.textContent = formatSize(s.length);
    const left = node.offsetLeft + node.offsetWidth / 2;
    const width = track.offsetWidth || 1;
    tooltip.style.left = `${Math.max(0, Math.min(100, (left / width) * 100 * scale))}%`;
    tooltip.hidden = false;
  };
  const hide = () => {
    active = null;
    tooltip.hidden = true;
  };

  for (const s of segments) {
    const node = el(doc, 'span', undefined, `anatomy-seg ${fillClass(s)}`);
    node.style.width = `${s.width}%`;
    node.tabIndex = 0;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', segmentLabel(s, anatomy.total));
    node.dataset.block = s.block;
    node.addEventListener('mouseenter', () => show(node, s));
    node.addEventListener('focus', () => show(node, s));
    node.addEventListener('blur', hide);
    track.append(node);
  }
  // The tooltip stays while the pointer is anywhere over the bar (so it can be read),
  // and Escape dismisses it (WCAG 1.4.13).
  frame.addEventListener('mouseleave', () => {
    if (active && active !== doc.activeElement) hide();
  });
  frame.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  frame.append(track, tooltip);
  root.append(head, frame);

  if (legend) {
    const list = el(doc, 'ul', undefined, 'anatomy-legend');
    list.setAttribute('aria-hidden', 'true');
    for (const item of legendItems(segments)) {
      const li = el(doc, 'li', undefined, item.removed ? 'is-removed' : '');
      li.append(
        el(doc, 'span', undefined, `swatch ${fillClass(item)}`),
        el(doc, 'span', item.name, 'legend-name'),
        el(doc, 'span', formatSize(item.bytes), 'legend-size mono'),
      );
      list.append(li);
    }
    root.append(list);
  }
  root.append(srTable(doc, segments, anatomy.total, caption));
  return root;
}

/**
 * Before and after bars, stacked, at one scale: the removed parts of "before" fade to an
 * outline, and "after" is as much shorter as the file got.
 *
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/anatomy.js').Anatomy} input.before
 * @param {import('../core/anatomy.js').Anatomy} input.after
 * @param {{label: string}[]} input.removed  strip.removed
 * @param {Partial<Record<string, import('../core/risk.js').Severity>>} [input.severities]
 * @returns {HTMLElement}
 */
export function createAnatomyComparison({ doc, before, after, removed, severities }) {
  const root = el(doc, 'div', undefined, 'anatomy-compare');
  const id = uniqueId('anatomy');
  root.id = id;
  const removedLabels = new Set(removed.map((r) => r.label));
  // A redrawn file shares no parts with the original: everything counts as removed.
  if (removedLabels.has('all metadata')) {
    for (const s of before.segments) for (const l of s.labels) removedLabels.add(l);
  }
  root.append(
    createAnatomyBar({
      doc,
      anatomy: before,
      label: 'Before',
      severities,
      removedLabels,
      legend: false,
    }),
    createAnatomyBar({
      doc,
      anatomy: after,
      label: 'After',
      scale: before.total > 0 ? after.total / before.total : 1,
      legend: false,
    }),
  );
  return root;
}
