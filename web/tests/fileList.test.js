// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { assessRisk } from '../src/core/risk.js';
import { readMetadata } from '../src/core/reader.js';
import { extensionMismatch, formatSize, renderFileCard } from '../src/ui/fileList.js';
import { loadFixture } from './fixtures.js';

async function card(name) {
  const bytes = loadFixture(name);
  const result = await readMetadata(bytes);
  const report = assessRisk(result, rules);
  return renderFileCard({ name, size: bytes.length, result, report, categories: rules.categories });
}

describe('renderFileCard', () => {
  it('gps_full.jpg: CRITICAL · 100/100 with 8 findings', async () => {
    const c = await card('gps_full.jpg');
    const badge = c.querySelector('.risk-badge');
    expect(badge.textContent).toBe('CRITICAL · 100/100');
    expect(badge.classList.contains('level-critical')).toBe(true);
    expect(c.querySelectorAll('.finding')).toHaveLength(8);
    expect(c.querySelector('.finding-title').textContent).toBe(
      '📍 Exact location revealed · 48.8584, 2.2945',
    );
  });

  it('shows fields under category headings, technical ones collapsed', async () => {
    const c = await card('gps_full.jpg');
    const headings = [...c.querySelectorAll('.field-group h3')].map((h) => h.textContent);
    expect(headings).toEqual([
      '📍 Location',
      '📷 Device',
      '🕒 Time',
      '👤 People',
      '🛠 Software & editing',
    ]);
    const technical = c.querySelector('details.technical');
    expect(technical.open).toBe(false);
    expect(technical.querySelector('summary').textContent).toMatch(/^Technical details \(\d+\)$/);
  });

  it('clean.jpg: no hidden personal data', async () => {
    const c = await card('clean.jpg');
    expect(c.querySelector('.risk-badge').textContent).toBe('LOW · 0/100');
    expect(c.textContent).toContain('✅ No hidden personal data found');
    expect(c.querySelectorAll('.finding')).toHaveLength(0);
  });

  it('png_trailer.png: shows the hidden-data finding', async () => {
    const c = await card('png_trailer.png');
    expect(c.querySelector('.risk-badge').textContent).toBe('HIGH · 15/100');
    expect(c.textContent).toContain('Hidden data after the image');
  });

  it('png_as_jpg.jpg: names the real type', async () => {
    const c = await card('png_as_jpg.jpg');
    expect(c.querySelector('.card-meta').textContent).toContain('PNG file named .jpg');
  });

  it('not_image.txt: friendly error, no badge', async () => {
    const c = await card('not_image.txt');
    expect(c.querySelector('.risk-badge')).toBeNull();
    expect(c.querySelector('.error').textContent).toMatch(/doesn't look like an image/);
  });

  it('truncated.jpg: assessed and marked as damaged', async () => {
    const c = await card('truncated.jpg');
    expect(c.querySelector('.risk-badge').textContent).toMatch(/^CRITICAL/);
    expect(c.textContent).toContain('Damaged file');
  });

  it('never turns metadata into HTML', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const result = {
      ok: true,
      type: 'jpeg',
      fileSize: 1,
      malformed: false,
      error: null,
      fields: [{ key: 'Comment', rawKey: 'COM', value: evil, display: evil, source: 'comment' }],
      gps: null,
      hasThumbnail: false,
      thumbnailBytes: 0,
      orientation: null,
      containers: ['COM'],
      trailer: null,
      notes: [evil],
    };
    const report = assessRisk(result, rules);
    const c = renderFileCard({
      name: '<b>x</b>.jpg',
      size: 1,
      result,
      report,
      categories: rules.categories,
    });
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('b')).toBeNull();
    expect(c.textContent).toContain(evil);
  });
});

describe('helpers', () => {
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

  it('formats sizes', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(10840)).toBe('10.6 KB');
    expect(formatSize(50 * 1024 * 1024)).toBe('50.0 MB');
  });
});
