/**
 * Detect an image's real type from its first bytes ("magic bytes").
 * The file name is never used: a PNG renamed to .jpg is still a PNG.
 */

/** @typedef {'jpeg'|'png'|'webp'|'heic'|'avif'|'gif'|'tiff'|'unknown'} FileType */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HEIC_BRANDS = new Set(['heic', 'heix', 'mif1', 'msf1']);

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {string|number[]} expected ASCII text or byte values
 * @returns {boolean}
 */
function startsWithAt(bytes, offset, expected) {
  const values =
    typeof expected === 'string' ? [...expected].map((c) => c.charCodeAt(0)) : expected;
  if (offset + values.length > bytes.length) return false;
  return values.every((v, i) => bytes[offset + i] === v);
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @returns {string}
 */
function ascii4(bytes, offset) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

/**
 * Detect the file type from magic bytes. Never throws; short input gives 'unknown'.
 *
 * @param {Uint8Array} bytes
 * @returns {FileType}
 */
export function detectType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return 'unknown';

  if (startsWithAt(bytes, 0, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWithAt(bytes, 0, PNG_SIGNATURE)) return 'png';
  if (startsWithAt(bytes, 0, 'RIFF') && startsWithAt(bytes, 8, 'WEBP')) return 'webp';
  if (startsWithAt(bytes, 0, 'GIF87a') || startsWithAt(bytes, 0, 'GIF89a')) return 'gif';
  if (startsWithAt(bytes, 0, [0x49, 0x49, 0x2a, 0x00])) return 'tiff'; // "II*\0" little-endian
  if (startsWithAt(bytes, 0, [0x4d, 0x4d, 0x00, 0x2a])) return 'tiff'; // "MM\0*" big-endian

  // ISO base media file (HEIC/AVIF): [4-byte box size]["ftyp"][4-byte major brand]...
  if (startsWithAt(bytes, 4, 'ftyp')) {
    const brand = ascii4(bytes, 8);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (HEIC_BRANDS.has(brand)) return 'heic';
  }
  return 'unknown';
}
