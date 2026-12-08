/**
 * Container scanner: lists the metadata containers in a JPEG, PNG or WebP file,
 * without decoding any metadata.
 *
 * The file layout comes from walk.js, the same walkers the strippers use, so reading
 * and cleaning always agree on what is in the file. Bad input sets `malformed: true`
 * instead of throwing.
 */

import { MAX_STRUCTURES, isJpegMetadataMarker, walk } from './walk.js';

export { MAX_STRUCTURES };

/**
 * @typedef {object} Block
 * @property {string} label       e.g. 'APP1:exif', 'PNG:tEXt', 'WEBP:EXIF'
 * @property {number} offset      start of the whole segment/chunk (marker or length field)
 * @property {number} length      total length of the segment/chunk in the file
 * @property {number} dataOffset  start of the payload
 * @property {number} dataLength  payload length
 */

/**
 * @typedef {object} ScanResult
 * @property {string[]} containers  labels in file order
 * @property {Block[]} blocks       one block per label, same order
 * @property {{offset: number, length: number} | null} trailer  bytes after the image end
 * @property {boolean} malformed
 * @property {string[]} notes
 */

/** Chunks that are the image itself, not metadata containers. */
export const PNG_IMAGE_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
export const WEBP_IMAGE_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF']);

/**
 * @param {import('./walk.js').Part} part
 * @returns {boolean}
 */
function isContainer(part) {
  if (part.kind === 'segment') return isJpegMetadataMarker(/** @type {number} */ (part.marker));
  if (part.kind !== 'chunk') return false;
  const type = /** @type {string} */ (part.type);
  return part.label.startsWith('PNG:') ? !PNG_IMAGE_CHUNKS.has(type) : !WEBP_IMAGE_CHUNKS.has(type);
}

/**
 * List the metadata containers in a file. Never throws.
 *
 * @param {Uint8Array} bytes
 * @param {string} type  result of detectType()
 * @returns {ScanResult}
 */
export function scanContainers(bytes, type) {
  /** @type {ScanResult} */
  const result = { containers: [], blocks: [], trailer: null, malformed: false, notes: [] };
  const layout = walk(bytes, type);
  if (!layout) {
    if (type !== 'unknown') result.notes.push(`Container scan is not supported for ${type}`);
    return result;
  }
  for (const part of layout.parts) {
    if (!isContainer(part)) continue;
    // Block length is the chunk without the WebP pad byte, as before the walker refactor.
    const length = part.label.startsWith('WEBP:') ? 8 + part.dataLength : part.length;
    result.containers.push(part.label);
    result.blocks.push({
      label: part.label,
      offset: part.offset,
      length,
      dataOffset: part.dataOffset,
      dataLength: part.dataLength,
    });
  }
  result.trailer = layout.trailer;
  result.malformed = layout.malformed;
  result.notes.push(...layout.notes);
  return result;
}
