/**
 * Lossless WebP stripper: copies the image/animation chunks byte-for-byte, leaves out
 * EXIF, XMP and unknown chunks, fixes the VP8X flags and the RIFF size.
 */

import { walkWebp } from '../walk.js';
import {
  KEEP_REASONS,
  OutputBuilder,
  addKept,
  addRemoved,
  requireWellFormed,
  wantsOrientation,
} from './common.js';
import { buildOrientationTiff, minimalOrientationValue } from './orientation.js';

const IMAGE_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF']);

/** VP8X flag bits (first payload byte). */
export const VP8X_FLAGS = Object.freeze({
  animation: 0x02,
  xmp: 0x04,
  exif: 0x08,
  alpha: 0x10,
  icc: 0x20,
});

const PAD = new Uint8Array(1);

/**
 * A WebP chunk: FourCC, LE size, data, and a 0 pad byte when the size is odd.
 * @param {string} type
 * @param {Uint8Array} data
 */
export function buildWebpChunk(type, data) {
  const out = new Uint8Array(8 + data.length + (data.length & 1));
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

/**
 * Strip metadata from a WebP without re-encoding.
 *
 * @param {Uint8Array} bytes
 * @param {import('./common.js').FormatStripOptions} options
 * @returns {import('./common.js').FormatStripResult}
 * @throws {import('./errors.js').StripError} 'malformed' if the structure is broken
 */
export function stripWebp(bytes, options) {
  const layout = walkWebp(bytes);
  requireWellFormed(layout);

  /** @type {import('./common.js').RemovedItem[]} */
  const removed = [];
  /** @type {import('./common.js').KeptItem[]} */
  const kept = [];
  /** @type {string[]} */
  const warnings = [];
  const chunks = layout.parts.filter((p) => p.kind === 'chunk');
  const vp8x = chunks.find((c) => c.type === 'VP8X' && c.dataLength >= 1);
  const orientation = wantsOrientation(options)
    ? /** @type {number} */ (options.orientation)
    : null;

  /** @type {Uint8Array[]} */
  const body = [];
  /** @type {Uint8Array|null} */
  let ownOrientationChunk = null;
  let iccKept = false;
  let vp8xIndex = -1;

  for (const chunk of chunks) {
    const type = /** @type {string} */ (chunk.type);
    const slice = bytes.subarray(chunk.offset, chunk.offset + chunk.length);
    // A chunk whose pad byte is missing (last byte of the file) gets one added.
    const needsPad = chunk.dataLength & 1 && chunk.length === 8 + chunk.dataLength;

    if (type === 'EXIF' && orientation !== null && vp8x) {
      const data = bytes.subarray(chunk.dataOffset, chunk.dataOffset + chunk.dataLength);
      if (minimalOrientationValue(data) === orientation && !ownOrientationChunk) {
        ownOrientationChunk = slice; // our own earlier output: keeps stripping idempotent
        continue;
      }
    }
    if (IMAGE_CHUNKS.has(type) || (type === 'ICCP' && options.keepColorProfile)) {
      if (type === 'VP8X') vp8xIndex = body.length;
      if (type === 'ICCP') {
        iccKept = true;
        addKept(kept, chunk.label, KEEP_REASONS.icc);
      }
      body.push(slice);
      if (needsPad) body.push(PAD);
    } else {
      addRemoved(removed, chunk.label, chunk.length);
    }
  }

  let orientationChunk = null;
  if (orientation !== null) {
    if (vp8x) {
      // EXIF goes after the image data, as in the WebP container spec.
      orientationChunk =
        ownOrientationChunk ?? buildWebpChunk('EXIF', buildOrientationTiff(orientation));
      body.push(orientationChunk);
      addKept(kept, 'orientation', KEEP_REASONS.orientation);
    } else {
      warnings.push(
        'This simple WebP has no extended header, so the rotation value could not be kept. ' +
          'Most WebP files are already stored upright.',
      );
    }
  }

  // Fix the VP8X flags to match the chunks that are left.
  if (vp8xIndex !== -1) {
    const original = body[vp8xIndex];
    let flags = original[8] & ~(VP8X_FLAGS.exif | VP8X_FLAGS.xmp);
    if (!iccKept) flags &= ~VP8X_FLAGS.icc;
    if (orientationChunk) flags |= VP8X_FLAGS.exif;
    if (flags !== original[8]) {
      const copy = original.slice(); // never modify the input
      copy[8] = flags;
      body[vp8xIndex] = copy;
    }
  }

  if (layout.trailer) addRemoved(removed, 'trailer', layout.trailer.length);

  const out = new OutputBuilder();
  const header = bytes.slice(0, 12);
  out.push(header);
  for (const piece of body) out.push(piece);
  // RIFF size = everything after the first 8 bytes.
  new DataView(header.buffer).setUint32(4, out.length - 8, true);
  return { bytes: out.toBytes(), removed, kept, warnings };
}
