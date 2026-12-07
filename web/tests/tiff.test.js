import { describe, expect, it } from 'vitest';
import { sanitizeTiff } from '../src/core/tiff.js';
import { readMetadata } from '../src/core/reader.js';
import { loadFixture } from './fixtures.js';

/** The TIFF bytes inside gps_full.jpg's APP1 (after "Exif\0\0"). */
function gpsFullTiff() {
  const bytes = loadFixture('gps_full.jpg');
  // SOI(2) + APP0 segment, then APP1: FF E1 [len] "Exif\0\0" TIFF...
  const app0Length = (bytes[4] << 8) | bytes[5];
  const app1 = 2 + 2 + app0Length;
  const length = (bytes[app1 + 2] << 8) | bytes[app1 + 3];
  return { bytes, start: app1 + 4 + 6, end: app1 + 2 + length };
}

/** Find the GPS IFD entry for a tag and return its byte offset in `bytes`. */
function findEntry(bytes, start, tag) {
  // Big-endian (piexif writes "MM"). Brute-force search for the 2-byte tag followed by type 5.
  for (let i = start; i + 12 < bytes.length; i++) {
    if (
      bytes[i] === tag >> 8 &&
      bytes[i + 1] === (tag & 0xff) &&
      bytes[i + 2] === 0 &&
      bytes[i + 3] === 5
    ) {
      return i;
    }
  }
  throw new Error('entry not found');
}

describe('sanitizeTiff', () => {
  it('finds no problems in a healthy EXIF block and changes nothing', () => {
    const { bytes, start, end } = gpsFullTiff();
    const copy = bytes.slice();
    expect(sanitizeTiff(copy, start, end)).toEqual([]);
    expect(copy).toEqual(bytes);
  });

  it('zeroes an entry whose count runs past the block, keeping the others', async () => {
    const { bytes, start, end } = gpsFullTiff();
    const copy = bytes.slice();
    const altitude = findEntry(copy, start, 0x0006); // GPSAltitude, RATIONAL
    copy.set([0x7f, 0xff, 0xff, 0xff], altitude + 4); // count = 2 billion
    const problems = sanitizeTiff(copy.slice(), start, end);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/tag 0x0006 claims 2147483647 values/);

    const result = await readMetadata(copy);
    expect(result.malformed).toBe(true);
    expect(result.gps.latitude).toBeCloseTo(48.8584, 4); // the rest is still read
    expect(result.notes.join('\n')).toMatch(/Damaged EXIF/);
  });

  it.each([
    ['too short', new Uint8Array(4)],
    ['bad byte order', new Uint8Array(16).fill(0x41)],
    ['bad magic', new Uint8Array([0x4d, 0x4d, 0, 0x2b, 0, 0, 0, 8, 0, 0, 0, 0])],
  ])('reports %s without throwing', (_label, bytes) => {
    expect(sanitizeTiff(bytes).length).toBe(1);
  });

  it('caps an IFD entry count that does not fit', () => {
    // MM, 42, IFD0 at 8, entry count 0xFFFF but no room for entries
    const bytes = new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0xff, 0xff, 0, 0]);
    const problems = sanitizeTiff(bytes);
    expect(problems[0]).toMatch(/claims 65535 entries/);
    expect((bytes[8] << 8) | bytes[9]).toBe(0);
  });
});
