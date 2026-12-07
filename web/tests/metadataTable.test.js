// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { assessRisk } from '../src/core/risk.js';
import { FRIENDLY_NAMES, friendlyName, splitKey } from '../src/ui/fieldNames.js';
import { SEARCH_THRESHOLD, createMetadataTable } from '../src/ui/metadataTable.js';
import { analyse, rules } from './uiHelpers.js';

afterEach(() => document.body.replaceChildren());

async function table(name) {
  const { result, report } = await analyse(name);
  const t = createMetadataTable({
    doc: document,
    report,
    categories: rules.categories,
    containers: result.containers,
  });
  document.body.append(t.button, t.panel);
  return { ...t, result };
}

/** Many fields, so the search box appears. */
function bigTable() {
  const fields = [];
  for (let i = 0; i < SEARCH_THRESHOLD; i += 1) {
    fields.push({
      key: `Custom${i}Tag`,
      rawKey: `Custom${i}Tag`,
      value: i,
      display: String(i),
      source: 'xmp',
    });
  }
  fields.push(
    { key: 'Make', rawKey: 'Make', value: 'FakeCam', display: 'FakeCam', source: 'ifd0' },
    { key: 'Orientation', rawKey: 'Orientation', value: 1, display: 'Horizontal', source: 'ifd0' },
  );
  const result = {
    ok: true,
    fields,
    gps: null,
    hasThumbnail: false,
    thumbnailBytes: 0,
    trailer: null,
    containers: [],
  };
  const report = assessRisk(result, rules);
  const t = createMetadataTable({ doc: document, report, categories: rules.categories });
  document.body.append(t.button, t.panel);
  return t;
}

const visibleGroups = (panel) =>
  [...panel.querySelectorAll('.field-group')].filter((g) => !g.hidden);

describe('metadata table', () => {
  it('is collapsed by default behind "All N fields"', async () => {
    const t = await table('gps_full.jpg');
    expect(t.count).toBe(t.result.fields.length);
    expect(t.button.textContent).toBe(`▾ All ${t.count} fields`);
    expect(t.button.getAttribute('aria-expanded')).toBe('false');
    expect(t.panel.hidden).toBe(true);
    t.button.click();
    expect(t.button.getAttribute('aria-expanded')).toBe('true');
    expect(t.panel.hidden).toBe(false);
  });

  it('shows category groups in engine order, technical last and collapsed', async () => {
    const t = await table('gps_full.jpg');
    const headings = [...t.panel.querySelectorAll('section.field-group h3')].map(
      (h) => h.textContent,
    );
    expect(headings).toEqual([
      '📍 Location',
      '📷 Device',
      '🕒 Time',
      '👤 People',
      '🛠 Software & editing',
    ]);
    const groups = [...t.panel.querySelectorAll('.field-group')];
    const technical = groups.at(-1);
    expect(technical.tagName).toBe('DETAILS');
    expect(technical.open).toBe(false);
    expect(technical.querySelector('summary').textContent).toMatch(/^Technical details \(\d+\)$/);
  });

  it('uses friendly names, keeps the original key, and adds units', async () => {
    const t = await table('gps_full.jpg');
    const row = (key) => t.panel.querySelector(`tbody tr[data-key="${key}"]`);
    expect(row('DateTimeOriginal').querySelector('.field-name').textContent).toBe('Date taken');
    expect(row('BodySerialNumber').querySelector('.field-name').textContent).toBe(
      'Camera serial number',
    );
    expect(row('GPSAltitude').querySelector('.field-name').textContent).toBe('Altitude');
    expect(row('GPSAltitude').querySelector('td').textContent).toBe('35 m');
    expect(row('Make').querySelector('.field-name').textContent).toBe('Camera maker');
    // The key as stored in the file is shown under the friendly name.
    expect(row('BodySerialNumber').querySelector('.field-key').textContent).toBe('SerialNumber');
  });

  it('shows the metadata block labels under the table', async () => {
    const t = await table('gps_full.jpg');
    expect(t.panel.querySelector('.blocks').textContent).toMatch(/^Metadata blocks: .*APP1:exif/);
  });

  it('search box only with more than 20 fields', async () => {
    const big = await table('gps_full.jpg');
    expect(big.count).toBeGreaterThan(SEARCH_THRESHOLD);
    expect(big.panel.querySelector('.field-search')).not.toBeNull();
    const small = await table('with_xmp.jpg');
    expect(small.count).toBeLessThanOrEqual(SEARCH_THRESHOLD);
    expect(small.panel.querySelector('.field-search')).toBeNull();
  });

  it('search filters by name, key or value and hides empty groups', () => {
    const t = bigTable();
    const input = t.panel.querySelector('.field-search');
    expect(input).not.toBeNull();
    expect(t.panel.querySelector(`label[for="${input.id}"]`)).not.toBeNull();

    const search = (q) => {
      input.value = q;
      input.dispatchEvent(new Event('input'));
    };

    search('camera maker'); // friendly name
    expect(visibleGroups(t.panel).map((g) => g.dataset.group)).toEqual(['device']);
    expect(t.panel.querySelector('.no-match').hidden).toBe(true);

    search('custom7tag'); // key, case-insensitive
    const shown = [...t.panel.querySelectorAll('tbody tr')].filter((r) => !r.hidden);
    expect(shown).toHaveLength(1);
    expect(visibleGroups(t.panel).map((g) => g.dataset.group)).toEqual(['other']);

    search('horizontal'); // value, inside the technical group: it opens
    const technical = t.panel.querySelector('details.technical');
    expect(technical.hidden).toBe(false);
    expect(technical.open).toBe(true);
    expect(visibleGroups(t.panel)).toEqual([technical]);

    search('nothing like this');
    expect(visibleGroups(t.panel)).toHaveLength(0);
    expect(t.panel.querySelector('.no-match').hidden).toBe(false);
    expect(t.panel.querySelector('.no-match').textContent).toBe('No fields match');

    search('');
    expect([...t.panel.querySelectorAll('tbody tr')].every((r) => !r.hidden)).toBe(true);
    expect(technical.open).toBe(false);
  });
});

describe('friendly names', () => {
  it('has at least 40 names', () => {
    expect(Object.keys(FRIENDLY_NAMES).length).toBeGreaterThanOrEqual(40);
  });

  it.each([
    ['DateTimeOriginal', 'Date taken'],
    ['BodySerialNumber', 'Camera serial number'],
    ['GPSAltitude', 'Altitude'],
    ['Make', 'Camera maker'],
    ['By-line', 'Photographer'],
    ['CreatorTool', 'Editing app'],
    ['creatortool', 'Editing app'],
  ])('%s → %s', (key, name) => {
    expect(friendlyName(key)).toBe(name);
  });

  it.each([
    ['LensSerialNumber', 'Lens Serial Number'],
    ['GPSSatellites', 'GPS Satellites'],
    ['photo_owner-name', 'Photo owner name'],
    ['xyz', 'Xyz'],
  ])('unknown key %s → %s', (key, name) => {
    expect(splitKey(key)).toBe(name);
  });

  it('unknown keys fall back to splitting', () => {
    expect(friendlyName('SomeVendorTag')).toBe('Some Vendor Tag');
  });
});
