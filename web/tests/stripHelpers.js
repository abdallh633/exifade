// Shared helpers for the stripping tests.
import { crc32 } from '../src/core/crc32.js';
import { walkJpeg, walkPng, walkWebp } from '../src/core/walk.js';
import { expected, fixtureNames, loadFixture } from './fixtures.js';

/** Valid fixtures that contain metadata (everything valid except the clean files). */
export const METADATA_FIXTURES = fixtureNames.filter(
  (n) => expected[n].valid && !n.startsWith('clean.') && n !== 'png_as_jpg.jpg',
);

export const CLEAN_FIXTURES = ['clean.jpg', 'clean.png', 'clean.webp', 'png_as_jpg.jpg'];

export { loadFixture };

/** Concatenate byte arrays. */
export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** A JPEG marker segment: FF marker, length, data. */
export function jpegSegment(marker, data) {
  const head = new Uint8Array([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff]);
  return concat(head, data);
}

/**
 * Rebuild clean.jpg with `segments` inserted after APP0 (and APP0 replaced if given).
 * @param {Uint8Array[]} segments
 * @param {Uint8Array} [app0]  replacement APP0 segment
 */
export function jpegWith(segments, app0) {
  const clean = loadFixture('clean.jpg');
  const parts = walkJpeg(clean).parts;
  const app0Part = parts[1];
  const head = clean.subarray(0, 2);
  const originalApp0 = clean.subarray(app0Part.offset, app0Part.offset + app0Part.length);
  const rest = clean.subarray(app0Part.offset + app0Part.length);
  return concat(head, app0 ?? originalApp0, ...segments, rest);
}

/**
 * The compressed image of a file, which stripping must never change.
 * JPEG: first SOS through EOI. PNG: IHDR + all IDAT data. WebP: image chunk payloads.
 */
export function imageData(bytes, type) {
  if (type === 'jpeg') {
    const parts = walkJpeg(bytes).parts;
    const sos = parts.find((p) => p.label === 'SOS');
    const eoi = parts.find((p) => p.label === 'EOI');
    return bytes.slice(sos.offset, eoi.offset + 2);
  }
  if (type === 'png') {
    const chunks = walkPng(bytes).parts.filter((p) => p.type === 'IHDR' || p.type === 'IDAT');
    return concat(...chunks.map((c) => bytes.subarray(c.dataOffset, c.dataOffset + c.dataLength)));
  }
  const keep = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANMF']);
  const chunks = walkWebp(bytes).parts.filter((p) => keep.has(p.type));
  return concat(...chunks.map((c) => bytes.subarray(c.dataOffset, c.dataOffset + c.dataLength)));
}

/** Every PNG chunk's stored CRC matches crc32(type + data). */
export function pngCrcsValid(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return walkPng(bytes)
    .parts.filter((p) => p.kind === 'chunk')
    .every((c) => {
      const stored = view.getUint32(c.dataOffset + c.dataLength);
      return crc32(bytes.subarray(c.offset + 4, c.dataOffset + c.dataLength)) === stored;
    });
}

/** Chunk types (PNG/WebP) in file order. */
export const chunkTypes = (walk) => walk.parts.filter((p) => p.kind === 'chunk').map((p) => p.type);

/** Labels of JPEG segments in file order. */
export const jpegLabels = (bytes) => walkJpeg(bytes).parts.map((p) => p.label);

export const typeOf = (name) => expected[name].type;
