/**
 * The work the Web Worker does, as plain functions: the worker and the main-thread
 * fallback both call these, so they behave the same.
 */

import rules from '../../../shared/rules.json';
import { readMetadata } from './reader.js';
import { assessRisk } from './risk.js';
import { stripMetadata } from './strip/index.js';
import { verifyClean } from './verify.js';

/**
 * @typedef {object} CleanOptions
 * @property {boolean} [keepOrientation]
 * @property {boolean} [keepColorProfile]
 * @property {number|null} [orientation]
 */

/**
 * Read and assess a file.
 * @param {ArrayBuffer} buffer
 */
export async function analyzeBuffer(buffer) {
  const result = await readMetadata(new Uint8Array(buffer));
  const report = assessRisk(result, rules);
  return { result, report };
}

/**
 * Strip a file, then verify the output by reading it again.
 * @param {ArrayBuffer} buffer
 * @param {CleanOptions} options
 * @param {import('./strip/index.js').Reencoder} [reencode]
 */
export async function cleanBuffer(buffer, options = {}, reencode) {
  const strip = await stripMetadata(new Uint8Array(buffer), { ...options, reencode });
  const verify = strip.ok && strip.bytes ? await verifyClean(strip.bytes, rules) : null;
  return { strip, verify };
}

/**
 * The bytes' own ArrayBuffer, copied only if the view doesn't cover all of it, so it can
 * be transferred without sending extra bytes.
 * @param {Uint8Array} bytes
 * @returns {ArrayBuffer}
 */
export function ownBuffer(bytes) {
  const { buffer, byteOffset, byteLength } = bytes;
  if (byteOffset === 0 && byteLength === buffer.byteLength)
    return /** @type {ArrayBuffer} */ (buffer);
  return /** @type {ArrayBuffer} */ (bytes.slice().buffer);
}

/**
 * Handle one worker request. Returns the reply and the buffers to transfer with it.
 *
 * Requests: `{id, op: 'ping'}`, `{id, op: 'analyze', buffer}`, `{id, op: 'clean', buffer, options}`.
 *
 * @param {any} message
 * @param {{ reencode?: import('./strip/index.js').Reencoder }} [env]
 * @returns {Promise<{ reply: any, transfer: ArrayBuffer[] }>}
 */
export async function handleRequest(message, { reencode } = {}) {
  const id = message?.id;
  try {
    switch (message?.op) {
      case 'ping':
        return { reply: { id, ok: true, canReencode: !!reencode }, transfer: [] };
      case 'analyze': {
        const { result, report } = await analyzeBuffer(message.buffer);
        return { reply: { id, ok: true, result, report }, transfer: [] };
      }
      case 'clean': {
        const { strip, verify } = await cleanBuffer(message.buffer, message.options, reencode);
        /** @type {ArrayBuffer[]} */
        const transfer = [];
        if (strip.bytes) {
          const buffer = ownBuffer(strip.bytes);
          strip.bytes = new Uint8Array(buffer);
          transfer.push(buffer);
        }
        /** @type {any} */
        const reply = { id, ok: true, strip, verify };
        // No canvas here: hand the original back, so the page can re-encode it itself.
        if (!strip.ok && !reencode && strip.type !== 'unknown') {
          reply.needsReencode = true;
          reply.buffer = message.buffer;
          transfer.push(message.buffer);
        }
        return { reply, transfer };
      }
      default:
        return {
          reply: { id, ok: false, error: `Unknown operation: ${message?.op}` },
          transfer: [],
        };
    }
  } catch (err) {
    return {
      reply: { id, ok: false, error: err instanceof Error ? err.message : String(err) },
      transfer: [],
    };
  }
}
