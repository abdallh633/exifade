/**
 * The smallest EXIF that keeps a photo upright: one Orientation tag, nothing else.
 * Also a tiny bounds-checked reader for the orientation value, so the strippers don't
 * need the full metadata reader.
 */

import { hasAsciiAt, u16be, u32be, walk } from '../walk.js';

export const ORIENTATION_TAG = 0x0112;
const SHORT = 3;

/** @param {number} orientation */
function check(orientation) {
  if (!Number.isInteger(orientation) || orientation < 1 || orientation > 8) {
    throw new RangeError(`Orientation must be an integer from 1 to 8, got ${orientation}`);
  }
}

/**
 * 26 bytes of big-endian TIFF: header, an IFD with one Orientation entry, no next IFD.
 *
 *   4D 4D 00 2A | 00 00 00 08 | 00 01 | 01 12 00 03 00 00 00 01 00 0N 00 00 | 00 00 00 00
 *   "MM"  42      IFD at 8      1 entry  tag    SHORT  count 1   value         next IFD 0
 *
 * @param {number} orientation  1-8
 * @returns {Uint8Array}
 */
export function buildOrientationTiff(orientation) {
  check(orientation);
  const bytes = new Uint8Array(26);
  const view = new DataView(bytes.buffer);
  bytes.set([0x4d, 0x4d, 0x00, 0x2a]);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, ORIENTATION_TAG);
  view.setUint16(12, SHORT);
  view.setUint32(14, 1);
  view.setUint16(18, orientation); // a SHORT sits left-aligned in the 4-byte value field
  view.setUint32(22, 0);
  return bytes;
}

/**
 * A complete JPEG APP1 segment: FF E1, length 34, "Exif\0\0", the 26 TIFF bytes.
 * @param {number} orientation  1-8
 * @returns {Uint8Array}  36 bytes
 */
export function buildOrientationApp1(orientation) {
  const tiff = buildOrientationTiff(orientation);
  const bytes = new Uint8Array(4 + 6 + tiff.length);
  bytes.set([0xff, 0xe1, 0x00, 2 + 6 + tiff.length]);
  bytes.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 4); // "Exif\0\0"
  bytes.set(tiff, 10);
  return bytes;
}

/**
 * True when `data` is exactly the minimal orientation TIFF for some orientation 1-8.
 * Lets the strippers keep their own earlier output as-is (stripping is idempotent).
 * @param {Uint8Array} data
 * @returns {number|null} the orientation, or null
 */
export function minimalOrientationValue(data) {
  if (data.length !== 26) return null;
  const value = u16be(data, 18);
  if (value < 1 || value > 8) return null;
  const expected = buildOrientationTiff(value);
  for (let i = 0; i < 26; i++) if (data[i] !== expected[i]) return null;
  return value;
}

/**
 * Read the Orientation tag (IFD0, 0x0112) from TIFF bytes. Every read is bounds-checked;
 * anything odd returns null.
 * @param {Uint8Array} tiff  starts with "II*\0" or "MM\0*"
 * @returns {number|null}  1-8, or null
 */
export function readTiffOrientation(tiff) {
  if (tiff.length < 8) return null;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  const big = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!little && !big) return null;
  const u16 = (/** @type {number} */ o) => (little ? tiff[o] | (tiff[o + 1] << 8) : u16be(tiff, o));
  const u32 = (/** @type {number} */ o) =>
    little
      ? (tiff[o] | (tiff[o + 1] << 8) | (tiff[o + 2] << 16) | (tiff[o + 3] << 24)) >>> 0
      : u32be(tiff, o);
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = Math.min(u16(ifd), Math.floor((tiff.length - ifd - 2) / 12));
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (u16(entry) !== ORIENTATION_TAG) continue;
    if (u16(entry + 2) !== SHORT || u32(entry + 4) < 1) return null;
    const value = u16(entry + 8);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

const EXIF_PREFIX = 'Exif\0\0';
const EXIF_LABELS = new Set(['APP1:exif', 'PNG:eXIf', 'WEBP:EXIF']);

/**
 * Find the orientation stored in a file's EXIF block, without the full reader.
 * Used when the caller didn't pass one. Never throws.
 * @param {Uint8Array} bytes
 * @param {string} type  detectType() result
 * @returns {number|null}  1-8, or null
 */
export function detectOrientation(bytes, type) {
  const layout = walk(bytes, type);
  if (!layout) return null;
  const block = layout.parts.find((p) => EXIF_LABELS.has(p.label));
  if (!block) return null;
  let data = bytes.subarray(block.dataOffset, block.dataOffset + block.dataLength);
  if (hasAsciiAt(data, 0, EXIF_PREFIX)) data = data.subarray(6);
  return readTiffOrientation(data);
}
