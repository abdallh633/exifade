/**
 * Capped zlib decompression for PNG zTXt / compressed iTXt chunks.
 *
 * A few kilobytes of zlib data can inflate to gigabytes (a "zip bomb"), so the output is
 * read chunk by chunk and the stream is cancelled as soon as it passes the cap: the whole
 * output is never buffered. Uses the standard DecompressionStream (browsers, workers and
 * Node 18+). The CLI does the same with zlib (cli/metascrub_cli/reader.py).
 */

export const MAX_INFLATED_BYTES = 100_000;

/**
 * @typedef {object} InflateResult
 * @property {Uint8Array} bytes   at most `max` bytes
 * @property {boolean} truncated  true when the output was longer than `max`
 */

/**
 * Inflate zlib ("deflate" format) data, keeping at most `max` bytes. Never throws.
 *
 * @param {Uint8Array} data
 * @param {number} [max]
 * @returns {Promise<InflateResult|null>} null when the data is damaged, incomplete or has
 *   bytes after the end of the stream, or when DecompressionStream is not available
 */
export async function inflateCapped(data, max = MAX_INFLATED_BYTES) {
  if (typeof DecompressionStream !== 'function') return null;
  let reader;
  try {
    const stream = new DecompressionStream('deflate');
    const writer = stream.writable.getWriter();
    // Not awaited: with backpressure, write() only resolves while the output is read.
    writer.write(/** @type {BufferSource} */ (data)).catch(() => {});
    writer.close().catch(() => {});
    reader = stream.readable.getReader();

    /** @type {Uint8Array[]} */
    const pieces = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, max - total);
      if (take > 0) pieces.push(value.subarray(0, take));
      total += take;
      if (take < value.length) {
        await reader.cancel().catch(() => {}); // stop inflating: the rest is never produced
        return { bytes: concat(pieces, total), truncated: true };
      }
    }
    return { bytes: concat(pieces, total), truncated: false };
  } catch {
    await reader?.cancel().catch(() => {});
    return null;
  }
}

/** @param {Uint8Array[]} pieces @param {number} total */
function concat(pieces, total) {
  const out = new Uint8Array(total);
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}
