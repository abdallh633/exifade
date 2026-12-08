import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { readMetadata } from '../src/core/reader.js';
import { stripMetadata } from '../src/core/strip/index.js';
import { buildPngChunk, stripPng } from '../src/core/strip/png.js';
import { buildOrientationTiff } from '../src/core/strip/orientation.js';
import { verifyClean } from '../src/core/verify.js';
import { walkPng } from '../src/core/walk.js';
import { ascii, chunkTypes, concat, imageData, loadFixture, pngCrcsValid } from './stripHelpers.js';

const DEFAULTS = { keepOrientation: true, keepColorProfile: true, orientation: null };

/** clean.png with `chunks` inserted right after IHDR. */
function pngWith(...chunks) {
  const clean = loadFixture('clean.png');
  const ihdr = walkPng(clean).parts.find((p) => p.type === 'IHDR');
  const end = ihdr.offset + ihdr.length;
  return concat(clean.subarray(0, end), ...chunks, clean.subarray(end));
}

describe('buildPngChunk', () => {
  it('writes length, type, data and a correct CRC', () => {
    const iend = buildPngChunk('IEND', new Uint8Array(0));
    expect([...iend]).toEqual([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  });
});

describe('fixtures', () => {
  it('text_chunks.png: only IHDR, IDAT and IEND remain, with valid CRCs', async () => {
    const r = await stripMetadata(loadFixture('text_chunks.png'));
    expect(chunkTypes(walkPng(r.bytes))).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(pngCrcsValid(r.bytes)).toBe(true);
    expect(r.removed.map((x) => x.label)).toEqual(['PNG:tEXt', 'PNG:iTXt', 'PNG:tIME', 'PNG:eXIf']);
  });

  it('png_trailer.png: the 19-byte trailer is gone', async () => {
    const r = await stripMetadata(loadFixture('png_trailer.png'));
    expect(r.removed).toEqual([
      { label: 'trailer', bytes: 19, description: 'Hidden data after the end of the image' },
    ]);
    expect(walkPng(r.bytes).trailer).toBeNull();
  });
});

describe('hand-built chunks', () => {
  it('keeps colour and transparency chunks, drops text, zTXt and unknown private chunks', () => {
    const input = pngWith(
      buildPngChunk('gAMA', Uint8Array.of(0, 0, 0xb1, 0x8f)),
      buildPngChunk('sRGB', Uint8Array.of(0)),
      buildPngChunk('pHYs', Uint8Array.of(0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1)),
      buildPngChunk(
        'zTXt',
        concat(ascii('Author\0\0'), Uint8Array.of(0x78, 0x9c, 3, 0, 0, 0, 0, 1)),
      ),
      buildPngChunk('prVt', ascii('private notes')),
    );
    const r = stripPng(input, DEFAULTS);
    expect(chunkTypes(walkPng(r.bytes))).toEqual(['IHDR', 'gAMA', 'sRGB', 'pHYs', 'IDAT', 'IEND']);
    expect(r.removed.map((x) => x.label)).toEqual(['PNG:zTXt', 'PNG:prVt']);
    expect(pngCrcsValid(r.bytes)).toBe(true);
    expect(imageData(r.bytes, 'png')).toEqual(imageData(input, 'png'));
  });

  it('keeps iCCP by default and drops it with keepColorProfile false', () => {
    const iccp = buildPngChunk(
      'iCCP',
      concat(ascii('Fake profile\0\0'), Uint8Array.of(0x78, 0x9c, 3, 0)),
    );
    const input = pngWith(iccp);
    expect(chunkTypes(walkPng(stripPng(input, DEFAULTS).bytes))).toContain('iCCP');
    const without = stripPng(input, { ...DEFAULTS, keepColorProfile: false });
    expect(chunkTypes(walkPng(without.bytes))).not.toContain('iCCP');
    expect(without.removed.map((x) => x.label)).toEqual(['PNG:iCCP']);
  });

  it('adds a minimal eXIf before IDAT for orientation 6, with a valid CRC', async () => {
    const r = stripPng(loadFixture('clean.png'), { ...DEFAULTS, orientation: 6 });
    const walk = walkPng(r.bytes);
    expect(chunkTypes(walk)).toEqual(['IHDR', 'eXIf', 'IDAT', 'IEND']);
    const exif = walk.parts.find((p) => p.type === 'eXIf');
    expect(r.bytes.subarray(exif.dataOffset, exif.dataOffset + exif.dataLength)).toEqual(
      buildOrientationTiff(6),
    );
    expect(pngCrcsValid(r.bytes)).toBe(true);
    expect((await readMetadata(r.bytes)).orientation).toBe(6);
    expect((await verifyClean(r.bytes, rules)).clean).toBe(true);
    // Running it again keeps the same eXIf (idempotent).
    expect(stripPng(r.bytes, { ...DEFAULTS, orientation: 6 }).bytes).toEqual(r.bytes);
  });

  it('keepOrientation false never adds eXIf', () => {
    const r = stripPng(loadFixture('clean.png'), {
      ...DEFAULTS,
      keepOrientation: false,
      orientation: 6,
    });
    expect(r.bytes).toEqual(loadFixture('clean.png'));
  });

  it('throws StripError("malformed") for a broken PNG', () => {
    const clean = loadFixture('clean.png');
    expect(() => stripPng(clean.subarray(0, 40), DEFAULTS)).toThrow(
      expect.objectContaining({ code: 'malformed' }),
    );
  });
});
