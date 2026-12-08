/**
 * The stripping dispatcher: picks the right lossless stripper for the file type, falls
 * back to an (injected) re-encoder when lossless cleaning isn't possible, and never
 * throws.
 */

import { detectType } from '../filetype.js';
import { StripError } from './errors.js';
import { stripJpeg } from './jpeg.js';
import { detectOrientation } from './orientation.js';
import { stripPng } from './png.js';
import { stripWebp } from './webp.js';

export { StripError };

/**
 * @typedef {object} ReencodeOutput
 * @property {Uint8Array} bytes
 * @property {string} mimeType  e.g. 'image/jpeg'
 */

/**
 * @typedef {(bytes: Uint8Array, mimeType: string) => Promise<ReencodeOutput>} Reencoder
 */

/**
 * @typedef {object} StripOptions
 * @property {boolean} [keepOrientation=true]   keep a minimal rotation tag (2-8)
 * @property {boolean} [keepColorProfile=true]  keep the ICC colour profile
 * @property {number|null} [orientation]        from the reader; read from the file if omitted
 * @property {Reencoder} [reencode]             fallback for damaged/unsupported files (Step 07)
 */

/**
 * @typedef {object} StripResult
 * @property {boolean} ok
 * @property {string} type  input type from detectType()
 * @property {'lossless'|'lossless-partial'|'reencode'|'none'} method
 * @property {Uint8Array|null} bytes  the cleaned file (a new array), null on failure
 * @property {string|null} mimeType  type of the cleaned file (a re-encoded HEIC is 'image/jpeg')
 * @property {number} originalSize
 * @property {number} cleanedSize
 * @property {import('./common.js').RemovedItem[]} removed
 * @property {import('./common.js').KeptItem[]} kept
 * @property {string[]} warnings
 * @property {'unsupported'|'malformed'|null} error
 * @property {string|null} message  detail for errors (not shown as the main text)
 */

export const REENCODE_WARNING =
  "Re-encoded: this file was damaged or in a format that can't be cleaned losslessly; quality may change slightly.";

const LOSSLESS = { jpeg: stripJpeg, png: stripPng, webp: stripWebp };

/** MIME types for detectType() results, for the re-encoder. */
export const MIME_TYPES = Object.freeze({
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  avif: 'image/avif',
  gif: 'image/gif',
  tiff: 'image/tiff',
});

/** @param {unknown} input @returns {Uint8Array} */
function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input))
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array(0);
}

/**
 * @param {string} type
 * @param {number} originalSize
 * @param {'unsupported'|'malformed'} error
 * @param {string} message
 * @returns {StripResult}
 */
function failure(type, originalSize, error, message) {
  return {
    ok: false,
    type,
    method: 'none',
    bytes: null,
    mimeType: null,
    originalSize,
    cleanedSize: 0,
    removed: [],
    kept: [],
    warnings: [],
    error,
    message,
  };
}

/**
 * @param {Reencoder} reencode
 * @param {Uint8Array} bytes
 * @param {string} type
 * @returns {Promise<StripResult>}
 */
async function viaReencode(reencode, bytes, type) {
  const mimeType =
    MIME_TYPES[/** @type {keyof typeof MIME_TYPES} */ (type)] ?? 'application/octet-stream';
  try {
    const output = await reencode(bytes, mimeType);
    const cleaned = output.bytes;
    return {
      ok: true,
      type,
      method: 'reencode',
      bytes: cleaned,
      mimeType: output.mimeType,
      originalSize: bytes.length,
      cleanedSize: cleaned.length,
      removed: [
        {
          label: 'all metadata',
          bytes: Math.max(0, bytes.length - cleaned.length),
          description: 'The image was redrawn, so none of the original metadata was copied',
        },
      ],
      kept: [],
      warnings: [REENCODE_WARNING],
      error: null,
      message: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return failure(type, bytes.length, 'unsupported', message);
  }
}

/**
 * Remove metadata from an image. Lossless for JPEG, PNG and WebP. Never throws, and
 * never modifies the input.
 *
 * @param {Uint8Array|ArrayBuffer} input
 * @param {StripOptions} [options]
 * @returns {Promise<StripResult>}
 */
export async function stripMetadata(input, options = {}) {
  const bytes = toBytes(input);
  const type = detectType(bytes);
  const { keepOrientation = true, keepColorProfile = true, reencode } = options;

  const stripper = LOSSLESS[/** @type {keyof typeof LOSSLESS} */ (type)];
  if (!stripper) {
    if (type !== 'unknown' && reencode) return viaReencode(reencode, bytes, type);
    const message =
      type === 'unknown'
        ? 'Not an image MetaScrub can read'
        : `${type.toUpperCase()} files can't be cleaned losslessly`;
    return failure(type, bytes.length, 'unsupported', message);
  }

  try {
    const orientation =
      options.orientation === undefined ? detectOrientation(bytes, type) : options.orientation;
    const result = stripper(bytes, { keepOrientation, keepColorProfile, orientation });
    return {
      ok: true,
      type,
      // A salvaged damaged JPEG is still lossless: the scan data is copied as it is.
      method: result.partial ? 'lossless-partial' : 'lossless',
      bytes: result.bytes,
      mimeType: MIME_TYPES[type],
      originalSize: bytes.length,
      cleanedSize: result.bytes.length,
      removed: result.removed,
      kept: result.kept,
      warnings: result.warnings,
      error: null,
      message: null,
    };
  } catch (err) {
    // StripError('malformed') is the expected case; anything else is treated the same,
    // because a damaged file must never crash the page.
    const code = err instanceof StripError ? err.code : 'malformed';
    const message = err instanceof Error ? err.message : String(err);
    if (reencode) {
      const redrawn = await viaReencode(reencode, bytes, type);
      // A damaged JPEG/PNG/WebP the browser can't decode either is still "damaged", not
      // "a format your browser can't open".
      return redrawn.ok ? redrawn : failure(type, bytes.length, code, message);
    }
    return failure(type, bytes.length, code, message);
  }
}
