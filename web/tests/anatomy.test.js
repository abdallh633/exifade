import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { BLOCK_NAMES, blockSeverities, buildAnatomy, segmentWidths } from '../src/core/anatomy.js';
import { analyzeBuffer, cleanBuffer } from '../src/core/engine.js';
import { readMetadata } from '../src/core/reader.js';
import { assessRisk } from '../src/core/risk.js';
import { fixtureNames, loadFixture } from './fixtures.js';

const blocks = (anatomy) => anatomy.segments.map((s) => s.block);

/** Segments are contiguous, in order, and cover the whole file. */
function expectCoversFile(anatomy, size) {
  let at = 0;
  for (const segment of anatomy.segments) {
    expect(segment.offset).toBe(at);
    expect(segment.length).toBeGreaterThan(0);
    at += segment.length;
  }
  expect(at).toBe(size);
  expect(anatomy.total).toBe(size);
}

describe('buildAnatomy', () => {
  it('gps_full.jpg: JFIF, EXIF with its thumbnail, structure and image data', async () => {
    const bytes = loadFixture('gps_full.jpg');
    const result = await readMetadata(bytes);
    const anatomy = buildAnatomy(bytes, { thumbnailBytes: result.thumbnailBytes });
    expect(anatomy.format).toBe('jpeg');
    expect(blocks(anatomy)).toEqual(
      expect.arrayContaining(['structure', 'jfif', 'exif', 'thumbnail', 'image']),
    );
    const thumb = anatomy.segments.find((s) => s.block === 'thumbnail');
    expect(thumb.length).toBe(result.thumbnailBytes);
    // The thumbnail sits at the end of the EXIF block.
    const exif = anatomy.segments.find((s) => s.block === 'exif');
    expect(thumb.offset).toBe(exif.offset + exif.length);
    expectCoversFile(anatomy, bytes.length);
  });

  it('adjacent parts of the same kind merge into one segment', () => {
    const anatomy = buildAnatomy(loadFixture('clean.jpg'));
    for (let i = 1; i < anatomy.segments.length; i++) {
      expect(anatomy.segments[i].block).not.toBe(anatomy.segments[i - 1].block);
    }
  });

  it('a trailer after the image end is its own last segment', () => {
    const bytes = loadFixture('jpeg_trailer.jpg');
    const anatomy = buildAnatomy(bytes);
    expect(blocks(anatomy).at(-1)).toBe('trailer');
    expectCoversFile(anatomy, bytes.length);
  });

  it('PNG text chunks, WebP EXIF, XMP, IPTC, ICC and comments are named', () => {
    expect(blocks(buildAnatomy(loadFixture('text_chunks.png')))).toContain('text');
    expect(blocks(buildAnatomy(loadFixture('exif.webp')))).toContain('exif');
    expect(blocks(buildAnatomy(loadFixture('with_xmp.jpg')))).toContain('xmp');
    expect(blocks(buildAnatomy(loadFixture('with_iptc.jpg')))).toContain('iptc');
    expect(blocks(buildAnatomy(loadFixture('with_icc.jpg')))).toContain('icc');
    expect(blocks(buildAnatomy(loadFixture('with_comment.jpg')))).toContain('comment');
    expect(blocks(buildAnatomy(loadFixture('png_trailer.png'))).at(-1)).toBe('trailer');
  });

  it('formats it cannot walk give null, and no fixture makes it throw', () => {
    expect(buildAnatomy(loadFixture('not_image.txt'))).toBeNull();
    expect(buildAnatomy(new Uint8Array(0))).toBeNull();
    for (const name of fixtureNames) {
      const bytes = loadFixture(name);
      const anatomy = buildAnatomy(bytes);
      if (anatomy) expectCoversFile(anatomy, bytes.length);
    }
  });

  it('damaged files still cover every byte', () => {
    for (const name of ['truncated.jpg', 'bad_length.jpg']) {
      const bytes = loadFixture(name);
      const anatomy = buildAnatomy(bytes);
      expectCoversFile(anatomy, bytes.length);
    }
  });

  it('every block kind has a display name', () => {
    for (const name of fixtureNames) {
      const anatomy = buildAnatomy(loadFixture(name));
      for (const segment of anatomy?.segments ?? []) {
        expect(BLOCK_NAMES[segment.block]).toBeTruthy();
      }
    }
  });

  it('the engine adds the anatomy before and after cleaning', async () => {
    const bytes = loadFixture('gps_full.jpg');
    const { anatomy } = await analyzeBuffer(bytes.slice().buffer);
    expect(blocks(anatomy)).toContain('thumbnail');
    const cleaned = await cleanBuffer(bytes.slice().buffer, {});
    expect(blocks(cleaned.anatomy)).not.toContain('exif');
    expect(blocks(cleaned.anatomy)).not.toContain('thumbnail');
    expect(cleaned.anatomy.total).toBe(cleaned.strip.cleanedSize);
  });
});

describe('blockSeverities', () => {
  it('colours EXIF by its worst finding, and the thumbnail and trailer by theirs', async () => {
    const bytes = loadFixture('gps_full.jpg');
    const result = await readMetadata(bytes);
    const report = assessRisk(result, rules);
    const severities = blockSeverities(report, result.fields);
    expect(severities.exif).toBe('critical');
    expect(severities.thumbnail).toBe('medium');
    const trailer = await readMetadata(loadFixture('jpeg_trailer.jpg'));
    expect(blockSeverities(assessRisk(trailer, rules), trailer.fields).trailer).toBe('high');
  });

  it('no report or no findings: nothing is coloured', () => {
    expect(blockSeverities(null)).toEqual({});
    expect(blockSeverities({ findings: [] }, [])).toEqual({});
  });
});

describe('segmentWidths', () => {
  const sum = (list) => list.reduce((a, b) => a + b, 0);

  it('is proportional to bytes and sums to 100', () => {
    const widths = segmentWidths([100, 300, 600]);
    expect(widths.map((w) => Math.round(w))).toEqual([10, 30, 60]);
    expect(sum(widths)).toBeCloseTo(100, 6);
  });

  it('gives tiny segments a minimum width and keeps the rest proportional', () => {
    const widths = segmentWidths([2, 10_000, 20, 90_000], 2);
    expect(widths[0]).toBe(2);
    expect(widths[2]).toBe(2);
    expect(widths[3] / widths[1]).toBeCloseTo(9, 6);
    expect(sum(widths)).toBeCloseTo(100, 6);
  });

  it('empty and invalid lengths get 0; all-empty gives all 0', () => {
    expect(segmentWidths([0, 50, -1, Number.NaN, 50])).toEqual([0, 50, 0, 0, 50]);
    expect(segmentWidths([0, 0])).toEqual([0, 0]);
    expect(segmentWidths([])).toEqual([]);
  });

  it('many tiny segments never overflow 100%', () => {
    const widths = segmentWidths([...Array(80).fill(1), 1_000_000], 1.5);
    expect(sum(widths)).toBeCloseTo(100, 6);
    expect(Math.min(...widths)).toBeGreaterThan(0);
  });
});
