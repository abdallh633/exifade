/**
 * CRC-32 (IEEE 802.3, polynomial 0xEDB88320), as used by PNG chunks and ZIP.
 * Table-based: one table lookup per byte.
 */

const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * Continue a CRC over more bytes. Start with crc = 0.
 * @param {Uint8Array} bytes
 * @param {number} [crc]  CRC of the bytes before these
 * @returns {number} unsigned 32-bit CRC
 */
export function crc32(bytes, crc = 0) {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * CRC of an ASCII string (handy for chunk types and tests).
 * @param {string} text
 */
export function crc32Text(text) {
  return crc32(Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff));
}
