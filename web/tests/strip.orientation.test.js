import exifr from 'exifr';
import { describe, expect, it } from 'vitest';
import {
  buildOrientationApp1,
  buildOrientationTiff,
  minimalOrientationValue,
  readTiffOrientation,
} from '../src/core/strip/orientation.js';

describe('buildOrientationTiff', () => {
  it('is 26 bytes of big-endian TIFF with one Orientation entry', () => {
    expect([...buildOrientationTiff(6)]).toEqual([
      0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0,
      0,
    ]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('exifr reads %i back, with no other tags', async (n) => {
    const out = await exifr.parse(buildOrientationTiff(n), {
      tiff: true,
      mergeOutput: false,
      translateValues: false,
      translateKeys: true,
    });
    expect(out.ifd0).toEqual({ Orientation: n });
    expect(Object.keys(out)).toEqual(['ifd0']);
  });

  it.each([0, 9, -1, 1.5, Number.NaN, '6'])('throws for %j', (value) => {
    expect(() => buildOrientationTiff(/** @type {any} */ (value))).toThrow(RangeError);
  });
});

describe('buildOrientationApp1', () => {
  it('is FF E1 00 22 + Exif\\0\\0 + the TIFF bytes (36 bytes)', () => {
    const app1 = buildOrientationApp1(6);
    expect(app1.length).toBe(36);
    expect([...app1.subarray(0, 10)]).toEqual([
      0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    ]);
    expect(app1.subarray(10)).toEqual(buildOrientationTiff(6));
  });

  it('exifr reads it inside a JPEG as orientation 6', async () => {
    // SOI + APP1 + EOI is enough for exifr's orientation reader.
    const jpeg = new Uint8Array([0xff, 0xd8, ...buildOrientationApp1(6), 0xff, 0xd9]);
    expect(await exifr.orientation(jpeg)).toBe(6);
  });

  it('throws for values outside 1-8', () => {
    expect(() => buildOrientationApp1(0)).toThrow(RangeError);
  });
});

describe('reading orientation', () => {
  it('recognises the minimal TIFF', () => {
    expect(minimalOrientationValue(buildOrientationTiff(3))).toBe(3);
    const changed = buildOrientationTiff(3);
    changed[25] = 1; // a "next IFD" pointer: not minimal any more
    expect(minimalOrientationValue(changed)).toBeNull();
    expect(minimalOrientationValue(new Uint8Array(10))).toBeNull();
  });

  it('readTiffOrientation handles both byte orders', () => {
    expect(readTiffOrientation(buildOrientationTiff(8))).toBe(8);
    // Little-endian version of the same TIFF.
    const le = new Uint8Array([
      0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(readTiffOrientation(le)).toBe(5);
  });

  it.each([
    ['empty', new Uint8Array(0)],
    ['bad header', new Uint8Array(26).fill(0x41)],
    ['IFD past the end', new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0xff, 0xff, 0xff, 0xff])],
    ['no orientation tag', new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0])],
  ])('readTiffOrientation: %s → null', (_, bytes) => {
    expect(readTiffOrientation(bytes)).toBeNull();
  });

  it('readTiffOrientation rejects values outside 1-8 and huge entry counts safely', () => {
    const bad = buildOrientationTiff(1);
    bad[19] = 9;
    expect(readTiffOrientation(bad)).toBeNull();
    const many = buildOrientationTiff(2);
    many[8] = 0xff; // claims 65 000+ entries; only the ones that fit are read
    many[9] = 0xff;
    expect(readTiffOrientation(many)).toBe(2);
  });
});
