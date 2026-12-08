/**
 * Fallback cleaner: decode the image and draw it on a canvas, then save the pixels as a
 * new file. Nothing from the original file is copied, so no metadata survives, but the
 * image is re-compressed (quality may change slightly). Browser only; the browser APIs
 * are injected so this can be unit-tested with fakes.
 */

import { StripError } from './errors.js';

export const DECODE_ERROR_MESSAGE =
  "Your browser can't open this format. Try converting it to JPEG first, or use Safari for HEIC.";

/** Source types that can have transparency: saved as PNG so it isn't lost. */
const TRANSPARENT_SOURCES = new Set(['image/png', 'image/gif', 'image/webp', 'image/avif']);

export const JPEG_QUALITY = 0.95;

/**
 * @typedef {object} CanvasDeps
 * @property {(image: Blob, options?: object) => Promise<any>} createImageBitmap
 * @property {new (width: number, height: number) => any} OffscreenCanvas
 */

/** @returns {CanvasDeps} */
export function browserDeps() {
  const scope = /** @type {any} */ (globalThis);
  return {
    // Bound: browsers throw "Illegal invocation" if it's called as deps.createImageBitmap().
    createImageBitmap: scope.createImageBitmap?.bind(scope),
    OffscreenCanvas: scope.OffscreenCanvas,
  };
}

/**
 * The output type for a source type: PNG when the source may be transparent, else JPEG.
 * @param {string} mimeType
 */
export function outputTypeFor(mimeType) {
  return TRANSPARENT_SOURCES.has(mimeType) ? 'image/png' : 'image/jpeg';
}

/**
 * Re-encode an image through a canvas.
 *
 * @param {Uint8Array} bytes
 * @param {string} mimeType  the source type, e.g. 'image/heic'
 * @param {CanvasDeps} [deps]
 * @returns {Promise<{ bytes: Uint8Array, mimeType: string }>}
 * @throws {StripError} 'unsupported' when the browser can't decode or encode it
 */
export async function reencodeWithCanvas(bytes, mimeType, deps = browserDeps()) {
  if (
    typeof deps?.createImageBitmap !== 'function' ||
    typeof deps?.OffscreenCanvas !== 'function'
  ) {
    throw new StripError('unsupported', DECODE_ERROR_MESSAGE);
  }

  let bitmap;
  try {
    // 'from-image' applies the EXIF rotation to the pixels, so no orientation tag is needed.
    bitmap = await deps.createImageBitmap(
      new Blob([/** @type {BlobPart} */ (bytes)], { type: mimeType }),
      {
        imageOrientation: 'from-image',
      },
    );
  } catch {
    throw new StripError('unsupported', DECODE_ERROR_MESSAGE);
  }

  try {
    const outputType = outputTypeFor(mimeType);
    const canvas = new deps.OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    if (outputType === 'image/jpeg') {
      // JPEG has no transparency: paint white first, so transparent pixels don't turn black.
      context.fillStyle = '#fff';
      context.fillRect(0, 0, bitmap.width, bitmap.height);
    }
    context.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: outputType, quality: JPEG_QUALITY });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mimeType: blob.type || outputType };
  } catch {
    throw new StripError('unsupported', "This image couldn't be redrawn in your browser.");
  } finally {
    bitmap.close?.();
  }
}
