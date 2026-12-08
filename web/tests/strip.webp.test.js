import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { readMetadata } from '../src/core/reader.js';
import { stripMetadata } from '../src/core/strip/index.js';
import { buildOrientationTiff } from '../src/core/strip/orientation.js';
import { VP8X_FLAGS, buildWebpChunk, stripWebp } from '../src/core/strip/webp.js';
import { verifyClean } from '../src/core/verify.js';
import { u32le, walkWebp } from '../src/core/walk.js';
import { ascii, chunkTypes, concat, loadFixture } from './stripHelpers.js';

const DEFAULTS = { keepOrientation: true, keepColorProfile: true, orientation: null };

const vp8xFlags = (bytes) => {
  const vp8x = walkWebp(bytes).parts.find((p) => p.type === 'VP8X');
  return bytes[vp8x.dataOffset];
};

/** Rebuild a WebP from its header and the given chunks, with a correct RIFF size. */
function riff(...chunks) {
  const body = concat(ascii('WEBP'), ...chunks);
  const head = concat(ascii('RIFF'), new Uint8Array(4));
  new DataView(head.buffer).setUint32(4, body.length, true);
  return concat(head, body);
}

describe('buildWebpChunk', () => {
  it('pads odd-sized chunks to an even length', () => {
    expect([...buildWebpChunk('TEST', Uint8Array.of(7))]).toEqual([
      ...ascii('TEST'),
      1,
      0,
      0,
      0,
      7,
      0,
    ]);
  });
});

describe('exif.webp', () => {
  it('drops EXIF and XMP, clears their VP8X flags and fixes the RIFF size', async () => {
    const input = loadFixture('exif.webp');
    expect(vp8xFlags(input) & (VP8X_FLAGS.exif | VP8X_FLAGS.xmp)).not.toBe(0);
    const r = await stripMetadata(input);
    const walk = walkWebp(r.bytes);
    expect(walk.malformed).toBe(false);
    expect(chunkTypes(walk)).not.toContain('EXIF');
    expect(chunkTypes(walk)).not.toContain('XMP ');
    expect(vp8xFlags(r.bytes) & (VP8X_FLAGS.exif | VP8X_FLAGS.xmp)).toBe(0);
    expect(u32le(r.bytes, 4)).toBe(r.bytes.length - 8);
    expect(r.removed.map((x) => x.label)).toEqual(['WEBP:EXIF', 'WEBP:XMP ']);
  });

  it('keeps orientation 6 as a minimal EXIF chunk and sets the EXIF flag', async () => {
    const r = await stripMetadata(loadFixture('exif.webp'), { orientation: 6 });
    const walk = walkWebp(r.bytes);
    const exif = walk.parts.find((p) => p.type === 'EXIF');
    expect(r.bytes.subarray(exif.dataOffset, exif.dataOffset + exif.dataLength)).toEqual(
      buildOrientationTiff(6),
    );
    expect(vp8xFlags(r.bytes) & VP8X_FLAGS.exif).toBe(VP8X_FLAGS.exif);
    expect(u32le(r.bytes, 4)).toBe(r.bytes.length - 8);
    expect((await readMetadata(r.bytes)).orientation).toBe(6);
    expect((await verifyClean(r.bytes, rules)).clean).toBe(true);
    // Idempotent.
    expect((await stripMetadata(r.bytes)).bytes).toEqual(r.bytes);
  });
});

describe('hand-built files', () => {
  it('a simple WebP (no VP8X) cannot hold orientation: warns and stays unchanged', () => {
    const clean = loadFixture('clean.webp');
    expect(chunkTypes(walkWebp(clean))).not.toContain('VP8X');
    const r = stripWebp(clean, { ...DEFAULTS, orientation: 6 });
    expect(r.bytes).toEqual(clean);
    expect(r.warnings).toHaveLength(1);
  });

  it('drops ICCP and its flag with keepColorProfile false; drops unknown chunks', () => {
    const input = loadFixture('exif.webp');
    const parts = walkWebp(input).parts.filter((p) => p.kind === 'chunk');
    const slice = (p) => input.subarray(p.offset, p.offset + p.length);
    const vp8x = slice(parts.find((p) => p.type === 'VP8X')).slice();
    vp8x[8] |= VP8X_FLAGS.icc;
    const image = parts.filter((p) => !['VP8X', 'EXIF', 'XMP '].includes(p.type)).map(slice);
    const built = riff(
      vp8x,
      buildWebpChunk('ICCP', ascii('fake icc profile')),
      ...image,
      buildWebpChunk('ZZZZ', ascii('odd')),
    );
    expect(walkWebp(built).malformed).toBe(false);

    const kept = stripWebp(built, DEFAULTS);
    expect(chunkTypes(walkWebp(kept.bytes))).toContain('ICCP');
    expect(vp8xFlags(kept.bytes) & VP8X_FLAGS.icc).toBe(VP8X_FLAGS.icc);
    expect(kept.removed.map((x) => x.label)).toEqual(['WEBP:ZZZZ']);
    expect(kept.removed[0].bytes).toBe(12); // header + 3 bytes + pad

    const dropped = stripWebp(built, { ...DEFAULTS, keepColorProfile: false });
    expect(chunkTypes(walkWebp(dropped.bytes))).not.toContain('ICCP');
    expect(vp8xFlags(dropped.bytes) & VP8X_FLAGS.icc).toBe(0);
    expect(u32le(dropped.bytes, 4)).toBe(dropped.bytes.length - 8);
  });

  it('throws StripError("malformed") for a broken WebP', () => {
    const clean = loadFixture('clean.webp');
    expect(() => stripWebp(clean.subarray(0, 30), DEFAULTS)).toThrow(
      expect.objectContaining({ code: 'malformed' }),
    );
  });
});
