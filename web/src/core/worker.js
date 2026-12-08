/**
 * The Web Worker: reading, cleaning and verifying run here, so big files never freeze
 * the page. Buffers are transferred in both directions (no copies).
 */

import { handleRequest } from './engine.js';
import { reencodeWithCanvas } from './strip/canvas.js';

const scope = /** @type {any} */ (globalThis);

// Only offer re-encoding if this worker can draw (OffscreenCanvas). Otherwise the page
// does it on the main thread with a normal <canvas>.
const reencode =
  typeof scope.OffscreenCanvas === 'function' && typeof scope.createImageBitmap === 'function'
    ? (/** @type {Uint8Array} */ bytes, /** @type {string} */ mimeType) =>
        reencodeWithCanvas(bytes, mimeType)
    : undefined;

scope.addEventListener('message', async (/** @type {MessageEvent} */ event) => {
  const { reply, transfer } = await handleRequest(event.data, { reencode });
  scope.postMessage(reply, transfer);
});
