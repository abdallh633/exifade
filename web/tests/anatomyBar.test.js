// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { blockSeverities } from '../src/core/anatomy.js';
import { analyzeBuffer, cleanBuffer } from '../src/core/engine.js';
import {
  MIN_SEGMENT_PERCENT,
  barSegments,
  createAnatomyBar,
  createAnatomyComparison,
  legendItems,
  segmentLabel,
} from '../src/ui/anatomyBar.js';
import { EXAMPLE_ANATOMY } from '../src/ui/exampleAnatomy.js';
import { loadFixture } from './fixtures.js';

async function gpsFull() {
  const bytes = loadFixture('gps_full.jpg');
  const { result, report, anatomy } = await analyzeBuffer(bytes.slice().buffer);
  return { anatomy, severities: blockSeverities(report, result.fields) };
}

const widthOf = (node) => Number.parseFloat(node.style.width);

describe('barSegments', () => {
  it('widths are proportional to bytes, with a minimum for tiny blocks', async () => {
    const { anatomy } = await gpsFull();
    const segments = barSegments(anatomy);
    const total = segments.reduce((sum, s) => sum + s.width, 0);
    expect(total).toBeCloseTo(100, 6);
    for (const s of segments) expect(s.width).toBeGreaterThanOrEqual(MIN_SEGMENT_PERCENT - 1e-9);
    // SOI is 2 bytes of 10,840: far below 1.5%, so it gets the minimum.
    expect(segments[0].length).toBe(2);
    expect(segments[0].width).toBeCloseTo(MIN_SEGMENT_PERCENT, 6);
    // Bigger blocks keep their proportions to each other.
    const image = segments.find((s) => s.block === 'image');
    const thumb = segments.find((s) => s.block === 'thumbnail');
    expect(image.width / thumb.width).toBeCloseTo(image.length / thumb.length, 6);
  });

  it('colours metadata by severity, never the image data or structure', async () => {
    const { anatomy, severities } = await gpsFull();
    const segments = barSegments(anatomy, { severities });
    expect(segments.find((s) => s.block === 'exif').severity).toBe('critical');
    expect(segments.find((s) => s.block === 'thumbnail').severity).toBe('medium');
    expect(segments.find((s) => s.block === 'image').severity).toBeNull();
    expect(segments.find((s) => s.block === 'jfif').severity).toBeNull();
  });

  it('labels: name, size, share, risk and removed', async () => {
    const { anatomy, severities } = await gpsFull();
    const [exif] = barSegments(anatomy, {
      severities,
      removedLabels: new Set(['APP1:exif']),
    }).filter((s) => s.block === 'exif');
    expect(segmentLabel(exif, anatomy.total)).toBe('EXIF, 580 B, 5%, critical risk, removed');
    expect(segmentLabel({ ...exif, length: 2, severity: null, removed: false }, 10840)).toBe(
      'EXIF, 2 B, <1%',
    );
  });

  it('the legend has one row per kind, with total bytes', async () => {
    const { anatomy } = await gpsFull();
    const items = legendItems(barSegments(anatomy));
    const structure = items.find((i) => i.block === 'structure');
    const bytes = anatomy.segments
      .filter((s) => s.block === 'structure')
      .reduce((n, s) => n + s.length, 0);
    expect(structure.bytes).toBe(bytes);
    expect(new Set(items.map((i) => i.block)).size).toBe(items.length);
  });
});

describe('createAnatomyBar', () => {
  it('draws focusable segments with labels, a legend and a screen-reader table', async () => {
    const { anatomy, severities } = await gpsFull();
    const bar = createAnatomyBar({ doc: document, anatomy, label: 'File anatomy', severities });
    document.body.replaceChildren(bar);
    const track = bar.querySelector('.anatomy-track');
    expect(track.getAttribute('role')).toBe('group');
    expect(track.getAttribute('aria-label')).toBe(
      `File anatomy: 10.6 KB in ${anatomy.segments.length} parts`,
    );
    const segs = [...bar.querySelectorAll('.anatomy-seg')];
    expect(segs).toHaveLength(anatomy.segments.length);
    for (const seg of segs) {
      expect(seg.tabIndex).toBe(0);
      expect(seg.getAttribute('aria-label')).toBeTruthy();
      expect(widthOf(seg)).toBeGreaterThan(0);
    }
    expect(bar.querySelector('[data-block="exif"]').classList).toContain('sev-critical');
    expect(bar.querySelector('[data-block="image"]').className).not.toMatch(/sev-/);

    // Legend: visual only (the table carries the same data for screen readers).
    const legend = bar.querySelector('.anatomy-legend');
    expect(legend.getAttribute('aria-hidden')).toBe('true');
    expect(legend.textContent).toContain('Thumbnail2.1 KB');

    const table = bar.querySelector('table.anatomy-table');
    expect(table.parentElement.classList).toContain('visually-hidden');
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual([
      'Part',
      'Size',
      'Share',
      'Risk',
    ]);
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.children].map((c) => c.textContent),
    );
    expect(rows).toContainEqual(['EXIF', '580 B', '5%', 'critical']);
    expect(rows).toHaveLength(anatomy.segments.length);
  });

  it('focus and hover show the tooltip; blur and Escape hide it', async () => {
    const { anatomy } = await gpsFull();
    const bar = createAnatomyBar({ doc: document, anatomy, label: 'File anatomy' });
    document.body.replaceChildren(bar);
    const tooltip = bar.querySelector('.anatomy-tooltip');
    expect(tooltip.hidden).toBe(true);
    expect(tooltip.getAttribute('aria-hidden')).toBe('true');
    const thumb = bar.querySelector('[data-block="thumbnail"]');
    thumb.focus();
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toBe('Thumbnail2.1 KB');
    thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tooltip.hidden).toBe(true);
    bar.querySelector('[data-block="image"]').dispatchEvent(new MouseEvent('mouseenter'));
    expect(tooltip.textContent).toBe('Image data7.3 KB');
    thumb.focus();
    thumb.blur();
    expect(tooltip.hidden).toBe(true);
  });
});

describe('createAnatomyComparison', () => {
  it('marks removed parts in "before" and draws "after" to the same scale', async () => {
    const bytes = loadFixture('gps_full.jpg');
    const { anatomy } = await gpsFull();
    const { strip, anatomy: after } = await cleanBuffer(bytes.slice().buffer, {});
    const compare = createAnatomyComparison({
      doc: document,
      before: anatomy,
      after,
      removed: strip.removed,
    });
    const [beforeBar, afterBar] = compare.querySelectorAll('.anatomy');
    expect(beforeBar.querySelector('.anatomy-title').textContent).toBe('Before');
    expect(afterBar.querySelector('.anatomy-title').textContent).toBe('After');
    const removed = [...beforeBar.querySelectorAll('.is-removed')].map((s) => s.dataset.block);
    expect(removed).toEqual(['exif', 'thumbnail']);
    expect(beforeBar.querySelector('[data-block="image"]').classList).not.toContain('is-removed');
    expect(beforeBar.querySelector('[data-block="exif"]').getAttribute('aria-label')).toMatch(
      /removed$/,
    );
    const scale = widthOf(afterBar.querySelector('.anatomy-track'));
    expect(scale).toBeCloseTo((after.total / anatomy.total) * 100, 3);
  });

  it('a redrawn file counts every metadata part as removed', async () => {
    const { anatomy } = await gpsFull();
    const compare = createAnatomyComparison({
      doc: document,
      before: anatomy,
      after: anatomy,
      removed: [{ label: 'all metadata' }],
    });
    const before = compare.querySelector('.anatomy');
    const removed = [...before.querySelectorAll('.is-removed')].map((s) => s.dataset.block);
    expect(removed).toEqual(['jfif', 'exif', 'thumbnail']);
  });
});

describe('the "How it works" example', () => {
  it('is still exactly what the engine produces for gps_full.jpg', async () => {
    const bytes = loadFixture('gps_full.jpg');
    const analysed = await analyzeBuffer(bytes.slice().buffer);
    const cleaned = await cleanBuffer(bytes.slice().buffer, {
      keepOrientation: true,
      keepColorProfile: true,
    });
    expect(EXAMPLE_ANATOMY).toEqual({
      before: analysed.anatomy,
      after: cleaned.anatomy,
      removed: cleaned.strip.removed.map((r) => ({ label: r.label })),
      severities: blockSeverities(analysed.report, analysed.result.fields),
    });
  });
});
