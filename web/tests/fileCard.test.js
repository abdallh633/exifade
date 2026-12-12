// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assessRisk } from '../src/core/risk.js';
import { createErrorCard, createFileCard, extensionMismatch } from '../src/ui/fileCard.js';
import { NO_FINDINGS_TEXT } from '../src/ui/findingsList.js';
import { THUMBNAIL_CAPTION, isJpeg } from '../src/ui/thumbnailPreview.js';
import { NO_FINDINGS_SENTENCE, renderRiskBadge } from '../src/ui/riskBadge.js';
import { fakeLeaflet, fixtureCard, flush, installUrlSpies, rules } from './uiHelpers.js';

let spies;
beforeEach(() => {
  spies = installUrlSpies();
});
afterEach(() => {
  document.body.replaceChildren();
});

/** A minimal MetadataResult for hand-made cases. */
function fakeResult(overrides = {}) {
  return {
    ok: true,
    type: 'jpeg',
    fileSize: 1,
    malformed: false,
    error: null,
    fields: [],
    gps: null,
    hasThumbnail: false,
    thumbnailBytes: 0,
    thumbnailData: null,
    orientation: null,
    containers: [],
    trailer: null,
    notes: [],
    ...overrides,
  };
}

describe('risk badge', () => {
  it('gps_full.jpg: level text and score, level colour class', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const badge = element.querySelector('.risk-badge');
    expect(badge.querySelector('.risk-level').textContent).toBe('Critical');
    expect(badge.querySelector('.risk-score').textContent).toBe('100/100');
    expect(badge.querySelector('.level-chip').classList.contains('level-critical')).toBe(true);
    // The summary sentence is built from the top findings.
    expect(element.querySelector('.risk-sentence').textContent).toBe(
      "The exact location, the camera's serial number and a name are stored in this file. 4 more findings below.",
    );
    expect(badge.getAttribute('aria-label')).toBe('Privacy risk critical, score 100 out of 100');
    expect(element.classList.contains('level-critical')).toBe(true);
  });

  it('clean.jpg: LOW 0/100 and the friendly no-findings message', async () => {
    const { element } = await fixtureCard('clean.jpg');
    expect(element.querySelector('.risk-badge').textContent).toBe('Low0/100');
    expect(element.querySelector('.risk-sentence').textContent).toBe(NO_FINDINGS_SENTENCE);
    expect(element.querySelector('.message.ok').textContent).toBe(NO_FINDINGS_TEXT);
    expect(element.querySelectorAll('.finding')).toHaveLength(0);
  });

  it('not_image.txt: grey "Not an image" card, no findings, no preview URL', async () => {
    const { element } = await fixtureCard('not_image.txt');
    const badge = element.querySelector('.risk-badge');
    expect(badge.textContent).toBe('Not an image');
    expect(badge.querySelector('.level-chip').classList.contains('level-none')).toBe(true);
    expect(element.classList.contains('level-none')).toBe(true);
    expect(element.querySelector('.error').textContent).toMatch(/doesn't look like an image/);
    expect(element.querySelector('.findings')).toBeNull();
    expect(spies.create).not.toHaveBeenCalled();
  });

  it('a corrupt file is "Unreadable"', () => {
    const report = assessRisk(fakeResult({ ok: false, error: 'corrupt' }), rules);
    expect(renderRiskBadge(document, report, 'corrupt').textContent).toBe('Unreadable');
  });
});

describe('card header', () => {
  it('shows the full name in a title and type + size', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const title = element.querySelector('.card-title');
    expect(title.textContent).toBe('gps_full.jpg');
    expect(title.title).toBe('gps_full.jpg');
    expect(element.querySelector('.card-meta').textContent).toMatch(/^JPEG · \d+\.\d KB$/);
  });

  it('png_as_jpg.jpg: names the real type', async () => {
    const { element } = await fixtureCard('png_as_jpg.jpg');
    expect(element.querySelector('.card-meta').textContent).toContain('PNG file named .jpg');
  });

  it('truncated.jpg: assessed and marked as damaged', async () => {
    const { element } = await fixtureCard('truncated.jpg');
    expect(element.querySelector('.risk-level').textContent).toBe('Critical');
    expect(element.textContent).toContain('Damaged file');
  });

  it('preview uses an object URL and falls back to an icon when it cannot be shown', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const img = element.querySelector('.card-preview img');
    expect(img.getAttribute('src')).toBe('blob:test/1');
    img.dispatchEvent(new Event('error')); // e.g. HEIC in Chrome
    expect(element.querySelector('.card-preview img')).toBeNull();
    expect(element.querySelector('.preview-placeholder')).not.toBeNull();
    expect(spies.revoke).toHaveBeenCalledWith('blob:test/1');
  });
});

describe('findings', () => {
  it('gps_full.jpg: 8 findings in engine order, first expanded, others collapsed', async () => {
    const { element, report } = await fixtureCard('gps_full.jpg');
    const items = [...element.querySelectorAll('.finding')];
    expect(items).toHaveLength(8);
    expect(items.map((i) => i.dataset.id)).toEqual(report.findings.map((f) => f.id));
    const toggles = items.map((i) => i.querySelector('.finding-toggle'));
    expect(toggles.map((t) => t.getAttribute('aria-expanded'))).toEqual([
      'true',
      ...Array(7).fill('false'),
    ]);
    const first = items[0];
    expect(first.querySelector('.finding-title').textContent).toBe('Exact location revealed');
    expect(first.querySelector('.finding-evidence').textContent).toBe('48.8584, 2.2945');
    expect(first.querySelector('.finding-details').hidden).toBe(false);
    expect(items[1].querySelector('.finding-details').hidden).toBe(true);
  });

  it('toggling a finding updates aria-expanded and shows the explanation + advice', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const item = element.querySelectorAll('.finding')[1];
    const toggle = item.querySelector('.finding-toggle');
    const details = item.querySelector('.finding-details');
    expect(details.id).toBe(toggle.getAttribute('aria-controls'));
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(details.hidden).toBe(false);
    expect(details.querySelector('.finding-explanation').textContent.length).toBeGreaterThan(10);
    expect(details.querySelector('.finding-advice').textContent.length).toBeGreaterThan(10);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(details.hidden).toBe(true);
  });

  it('gps-extra evidence carries the unit', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const extra = element.querySelector('[data-id="gps-extra"] .finding-evidence');
    expect(extra.textContent).toBe('35 m +2 more');
  });
});

describe('hidden thumbnail preview', () => {
  it('gps_full.jpg: [View] shows the JPEG thumbnail with the caption', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const item = element.querySelector('[data-id="embedded-thumbnail"]');
    const view = item.querySelector('.thumb-button');
    expect(view.textContent).toBe('View');
    expect(item.querySelector('.thumbnail-preview').hidden).toBe(true);
    view.click();
    const img = item.querySelector('.thumbnail-preview img');
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toMatch(/^blob:test\//);
    expect(item.querySelector('figcaption').textContent).toBe(THUMBNAIL_CAPTION);
    expect(view.getAttribute('aria-expanded')).toBe('true');
    expect(view.textContent).toBe('Hide');
    // The blob handed to createObjectURL is the JPEG thumbnail.
    const blob = spies.create.mock.calls.at(-1)[0];
    expect(blob.type).toBe('image/jpeg');
  });

  it('non-JPEG thumbnail bytes: no <img>, "unknown format"', () => {
    const result = fakeResult({
      hasThumbnail: true,
      thumbnailBytes: 4,
      thumbnailData: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    });
    const report = assessRisk(result, rules);
    const { element } = createFileCard({
      name: 'x.jpg',
      size: 1,
      result,
      report,
      categories: rules.categories,
    });
    element.querySelector('.thumb-button').click();
    const panel = element.querySelector('.thumbnail-preview');
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.textContent).toBe('Thumbnail in unknown format');
  });

  it('isJpeg checks the FF D8 FF signature', () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
    expect(isJpeg(null)).toBe(false);
  });
});

describe('actions and cleanup', () => {
  it('has map, fields and remove buttons for gps_full.jpg', async () => {
    const { element } = await fixtureCard('gps_full.jpg');
    const labels = [...element.querySelectorAll('.card-actions button')].map((b) => b.textContent);
    expect(labels[0]).toBe('Show on map');
    expect(labels[1]).toMatch(/^All \d+ fields$/);
    expect(labels.at(-1)).toBe('Remove');
    // Every action button has an icon, hidden from screen readers.
    for (const b of element.querySelectorAll('.card-actions button')) {
      expect(b.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('no map button without GPS', async () => {
    const { element } = await fixtureCard('device_only.jpg');
    expect(element.querySelector('.map-button')).toBeNull();
  });

  it('destroy() revokes every object URL and removes the map', async () => {
    const L = fakeLeaflet();
    const card = await fixtureCard('gps_full.jpg', { loadLeaflet: async () => L });
    card.element.querySelector('[data-id="embedded-thumbnail"] .thumb-button').click();
    card.element.querySelector('.map-button').click();
    card.element.querySelector('.map-notice .button-primary').click();
    await flush();
    expect(L.map).toHaveBeenCalledOnce();

    const created = spies.create.mock.results.map((r) => r.value);
    expect(created).toHaveLength(3); // preview + thumbnail inset + thumbnail panel
    card.destroy();
    expect(spies.revoke.mock.calls.map((c) => c[0]).sort()).toEqual(created.sort());
    expect(L.instance.remove).toHaveBeenCalledOnce();
    card.destroy(); // twice is harmless
    expect(spies.revoke).toHaveBeenCalledTimes(3);
  });

  it('the Remove button hands the card to onRemove', async () => {
    let removed = null;
    const card = await fixtureCard('clean.jpg', { onRemove: (c) => (removed = c) });
    card.element.querySelector('.remove-button').click();
    expect(removed).toBe(card);
  });

  it('error cards have a remove button too', () => {
    let removed = null;
    const card = createErrorCard({
      name: 'huge.jpg',
      message: 'Too big',
      onRemove: (c) => (removed = c),
    });
    expect(card.element.querySelector('.error').textContent).toBe('Too big');
    card.element.querySelector('.remove-button').click();
    expect(removed).toBe(card);
  });
});

describe('XSS', () => {
  it('never turns metadata into HTML', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const result = fakeResult({
      fields: [{ key: 'Comment', rawKey: 'COM', value: evil, display: evil, source: 'comment' }],
      containers: ['COM'],
      notes: [evil],
    });
    const report = assessRisk(result, rules);
    const { element } = createFileCard({
      name: '<b>x</b>.jpg',
      size: 1,
      result,
      report,
      categories: rules.categories,
    });
    element.querySelector('.fields-button').click();
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('b')).toBeNull();
    expect(element.textContent).toContain(evil);
    expect(element.querySelector('.finding-evidence').textContent).toBe(evil);
  });
});

describe('extensionMismatch', () => {
  it.each([
    ['png_as_jpg.jpg', 'png', 'PNG file named .jpg'],
    ['photo.JPG', 'jpeg', null],
    ['photo.jpeg', 'jpeg', null],
    ['noext', 'png', null],
    ['file.xyz', 'png', null],
    ['image.heif', 'heic', null],
  ])('extensionMismatch(%j, %j) → %j', (name, type, out) => {
    expect(extensionMismatch(name, type)).toBe(out);
  });
});
