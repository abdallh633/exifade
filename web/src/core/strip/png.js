/**
 * Lossless PNG stripper: copies the allowed chunks byte-for-byte (with their original
 * CRC) and leaves out everything else. IDAT (the compressed pixels) is never touched.
 */

import { crc32 } from '../crc32.js';
import { PNG_SIGNATURE, walkPng } from '../walk.js';
import {
  KEEP_REASONS,
  OutputBuilder,
  addKept,
  addRemoved,
  requireWellFormed,
  wantsOrientation,
} from './common.js';
import { buildOrientationTiff, minimalOrientationValue } from './orientation.js';

/** Chunks needed to decode and display the image correctly. */
const IMAGE_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
const COLOUR_CHUNKS = new Set(['tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'pHYs', 'bKGD']);
const ANIMATION_CHUNKS = new Set(['acTL', 'fcTL', 'fdAT']);

/** Every chunk type kept, besides iCCP (which depends on keepColorProfile). */
export const PNG_ALLOWED_CHUNKS = Object.freeze([
  ...IMAGE_CHUNKS,
  ...COLOUR_CHUNKS,
  ...ANIMATION_CHUNKS,
]);

/**
 * A complete PNG chunk: length, type, data, CRC-32 of type + data.
 * @param {string} type  4 ASCII characters
 * @param {Uint8Array} data
 * @returns {Uint8Array}
 */
export function buildPngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/**
 * Strip metadata from a PNG without re-encoding.
 *
 * @param {Uint8Array} bytes
 * @param {import('./common.js').FormatStripOptions} options
 * @returns {import('./common.js').FormatStripResult}
 * @throws {import('./errors.js').StripError} 'malformed' if the structure is broken
 */
export function stripPng(bytes, options) {
  const layout = walkPng(bytes);
  requireWellFormed(layout);

  const out = new OutputBuilder();
  /** @type {import('./common.js').RemovedItem[]} */
  const removed = [];
  /** @type {import('./common.js').KeptItem[]} */
  const kept = [];
  const orientation = wantsOrientation(options)
    ? /** @type {number} */ (options.orientation)
    : null;
  let orientationDone = orientation === null;

  out.push(Uint8Array.from(PNG_SIGNATURE));
  for (const part of layout.parts) {
    if (part.kind !== 'chunk') continue;
    const type = /** @type {string} */ (part.type);
    const slice = bytes.subarray(part.offset, part.offset + part.length);

    // eXIf must come before the first IDAT.
    if (!orientationDone && type === 'eXIf') {
      const data = bytes.subarray(part.dataOffset, part.dataOffset + part.dataLength);
      if (minimalOrientationValue(data) === orientation) {
        out.push(slice); // our own earlier output: keeps stripping idempotent
        addKept(kept, 'orientation', KEEP_REASONS.orientation);
        orientationDone = true;
        continue;
      }
    }
    if (!orientationDone && type === 'IDAT') {
      out.push(buildPngChunk('eXIf', buildOrientationTiff(/** @type {number} */ (orientation))));
      addKept(kept, 'orientation', KEEP_REASONS.orientation);
      orientationDone = true;
    }

    if (IMAGE_CHUNKS.has(type)) {
      out.push(slice);
    } else if (COLOUR_CHUNKS.has(type)) {
      out.push(slice);
      addKept(kept, part.label, KEEP_REASONS.pngColour);
    } else if (ANIMATION_CHUNKS.has(type)) {
      out.push(slice);
      addKept(kept, part.label, KEEP_REASONS.pngAnimation);
    } else if (type === 'iCCP' && options.keepColorProfile) {
      out.push(slice);
      addKept(kept, part.label, KEEP_REASONS.icc);
    } else {
      addRemoved(removed, part.label, part.length);
    }
  }

  if (layout.trailer) addRemoved(removed, 'trailer', layout.trailer.length);
  return { bytes: out.toBytes(), removed, kept, warnings: [] };
}
