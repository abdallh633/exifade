import { describe, expect, it } from 'vitest';
import { detectType } from '../src/core/filetype.js';
import { expected, fixtureNames, loadFixture } from './fixtures.js';

describe('detectType', () => {
  it.each(fixtureNames)('%s matches expected.json', (name) => {
    expect(detectType(loadFixture(name))).toBe(expected[name].type);
  });

  it('detects png_as_jpg.jpg as PNG from its bytes, not its name', () => {
    expect(detectType(loadFixture('png_as_jpg.jpg'))).toBe('png');
  });

  it.each([0, 1, 3, 8, 11])('returns unknown for %i bytes without throwing', (n) => {
    expect(detectType(new Uint8Array(n).fill(0xff))).toBe('unknown');
    expect(detectType(loadFixture('gps_full.jpg').subarray(0, n))).toBe('unknown');
  });

  it('returns unknown for non-Uint8Array input', () => {
    expect(detectType(/** @type {any} */ (null))).toBe('unknown');
    expect(detectType(/** @type {any} */ ('hello world!'))).toBe('unknown');
  });

  const ascii = (/** @type {string} */ s) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  const pad = (/** @type {Uint8Array} */ b) => {
    const out = new Uint8Array(16);
    out.set(b);
    return out;
  };

  it.each([
    ['GIF89a', 'gif'],
    ['GIF87a', 'gif'],
    ['II*\0', 'tiff'],
    ['MM\0*', 'tiff'],
    ['\0\0\0\x18ftypheic', 'heic'],
    ['\0\0\0\x18ftypheix', 'heic'],
    ['\0\0\0\x18ftypmif1', 'heic'],
    ['\0\0\0\x18ftypmsf1', 'heic'],
    ['\0\0\0\x1cftypavif', 'avif'],
    ['\0\0\0\x18ftypmp42', 'unknown'],
    ['RIFF\0\0\0\0WAVE', 'unknown'],
  ])('detects %j as %s', (magic, type) => {
    expect(detectType(pad(ascii(magic)))).toBe(type);
  });
});
