/**
 * Format walkers: list the FULL structure of a JPEG, PNG or WebP file, every byte
 * accounted for. Shared by the container scanner (reading) and the strippers
 * (cleaning), so both always agree on the file layout.
 *
 * Input files are untrusted. Every read is bounds-checked, loops are capped, and bad
 * input sets `malformed: true` (with a note) instead of throwing.
 */

/**
 * One piece of the file. Parts are contiguous and in file order, from offset 0 to
 * the end of the image; anything after that is the `trailer`.
 *
 * @typedef {object} Part
 * @property {'marker'|'fill'|'segment'|'entropy'|'signature'|'header'|'chunk'} kind
 *   marker: JPEG SOI/EOI/RSTn/TEM (no length field); fill: a JPEG 0xFF fill byte;
 *   segment: JPEG marker segment with a length; entropy: JPEG compressed scan data;
 *   signature: PNG signature; header: RIFF/WEBP header; chunk: PNG or WebP chunk
 * @property {string} label       e.g. 'SOI', 'DQT', 'APP1:exif', 'PNG:IDAT', 'WEBP:VP8X'
 * @property {number} offset      start of the part
 * @property {number} length      total bytes of the part (WebP: including the pad byte)
 * @property {number} dataOffset  start of the payload (after marker/length/type)
 * @property {number} dataLength  payload length
 * @property {number} [marker]    JPEG: second marker byte
 * @property {string} [type]      PNG/WebP: chunk type (FourCC)
 */

/**
 * @typedef {object} Walk
 * @property {'jpeg'|'png'|'webp'} format
 * @property {Part[]} parts
 * @property {{offset: number, length: number} | null} trailer  bytes after the image end
 * @property {boolean} malformed
 * @property {string[]} notes
 */

export const MAX_STRUCTURES = 10000;

const XMP_NAMESPACE = 'http://ns.adobe.com/xap/1.0/\0';

/** @param {Uint8Array} b @param {number} o */
export const u16be = (b, o) => (b[o] << 8) | b[o + 1];
/** @param {Uint8Array} b @param {number} o */
export const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
/** @param {Uint8Array} b @param {number} o */
export const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {string} text  ASCII (may contain \0)
 */
export function hasAsciiAt(bytes, offset, text) {
  if (offset < 0 || offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** @param {Uint8Array} bytes @param {number} offset */
export function fourCC(bytes, offset) {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

/**
 * @param {'jpeg'|'png'|'webp'} format
 * @returns {Walk}
 */
function emptyWalk(format) {
  return { format, parts: [], trailer: null, malformed: false, notes: [] };
}

/** @param {Walk} walk @param {string} note */
function fail(walk, note) {
  walk.malformed = true;
  walk.notes.push(note);
}

// ---------------------------------------------------------------- JPEG

/** Names of JPEG marker segments that aren't APPn/COM. */
const JPEG_NAMES = new Map([
  [0xc4, 'DHT'],
  [0xc8, 'JPG'],
  [0xcc, 'DAC'],
  [0xda, 'SOS'],
  [0xdb, 'DQT'],
  [0xdc, 'DNL'],
  [0xdd, 'DRI'],
  [0xde, 'DHP'],
  [0xdf, 'EXP'],
  [0xfe, 'COM'],
]);

/**
 * A readable label for a JPEG marker. APPn/COM are named by what their payload starts
 * with, using the same labels as the container scanner ('APP1:exif', 'APP2:icc', …).
 * @param {Uint8Array} bytes
 * @param {number} marker  second marker byte
 * @param {number} dataOffset
 */
export function jpegLabel(bytes, marker, dataOffset) {
  if (marker === 0xe1 && hasAsciiAt(bytes, dataOffset, 'Exif\0\0')) return 'APP1:exif';
  if (marker === 0xe1 && hasAsciiAt(bytes, dataOffset, XMP_NAMESPACE)) return 'APP1:xmp';
  if (marker === 0xe2 && hasAsciiAt(bytes, dataOffset, 'ICC_PROFILE\0')) return 'APP2:icc';
  if (marker === 0xed && hasAsciiAt(bytes, dataOffset, 'Photoshop 3.0\0')) return 'APP13:iptc';
  if (marker >= 0xe0 && marker <= 0xef) return `APP${marker - 0xe0}`;
  if (JPEG_NAMES.has(marker)) return /** @type {string} */ (JPEG_NAMES.get(marker));
  if (marker >= 0xc0 && marker <= 0xcf) return `SOF${marker - 0xc0}`;
  if (marker >= 0xf0 && marker <= 0xfd) return `JPG${marker - 0xf0}`;
  return `FF${marker.toString(16).toUpperCase().padStart(2, '0')}`;
}

/** True for APP0-APP15 and COM, the segments that can hold metadata. */
export const isJpegMetadataMarker = (/** @type {number} */ marker) =>
  (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;

/**
 * Find the next real marker inside entropy-coded scan data.
 * In scan data a literal 0xFF is written as FF 00, and FF D0-D7 are restart markers,
 * so the first FF followed by anything else is the next marker.
 * @param {Uint8Array} bytes
 * @param {number} from
 * @returns {number} offset of the 0xFF, or -1
 */
function findMarkerAfterScan(bytes, from) {
  // indexOf is native and fast, which matters for 20 MB photos.
  let i = bytes.indexOf(0xff, from);
  while (i !== -1 && i + 1 < bytes.length) {
    const next = bytes[i + 1];
    if (!(next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff)) return i;
    i = bytes.indexOf(0xff, i + 1);
  }
  return -1;
}

/**
 * JPEG: FF D8, then segments FF xx [2-byte big-endian length incl. itself][data]
 * until EOI (FF D9). SOS (FF DA) is followed by entropy-coded data.
 * @param {Uint8Array} bytes
 * @returns {Walk}
 */
export function walkJpeg(bytes) {
  const walk = emptyWalk('jpeg');
  const { parts } = walk;
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    fail(walk, 'JPEG does not start with the start-of-image marker');
    return walk;
  }
  parts.push({
    kind: 'marker',
    label: 'SOI',
    offset: 0,
    length: 2,
    dataOffset: 2,
    dataLength: 0,
    marker: 0xd8,
  });

  let pos = 2;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos + 2 > bytes.length) {
      fail(walk, 'JPEG ends before the end-of-image marker');
      return walk;
    }
    if (bytes[pos] !== 0xff) {
      fail(walk, `Expected a JPEG marker at offset ${pos}`);
      return walk;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xff) {
      // A fill byte before a marker: kept as its own 1-byte part so no byte is lost.
      parts.push({
        kind: 'fill',
        label: 'fill',
        offset: pos,
        length: 1,
        dataOffset: pos + 1,
        dataLength: 0,
      });
      pos += 1;
      continue;
    }
    if (marker === 0xd9) {
      parts.push({
        kind: 'marker',
        label: 'EOI',
        offset: pos,
        length: 2,
        dataOffset: pos + 2,
        dataLength: 0,
        marker,
      });
      const end = pos + 2;
      if (end < bytes.length) walk.trailer = { offset: end, length: bytes.length - end };
      return walk;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      const label = marker === 0x01 ? 'TEM' : `RST${marker - 0xd0}`;
      parts.push({
        kind: 'marker',
        label,
        offset: pos,
        length: 2,
        dataOffset: pos + 2,
        dataLength: 0,
        marker,
      });
      pos += 2; // standalone markers have no length field
      continue;
    }
    if (pos + 4 > bytes.length) {
      fail(walk, 'JPEG segment header is cut off');
      return walk;
    }
    const length = u16be(bytes, pos + 2);
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) {
      fail(
        walk,
        `JPEG segment FF${marker.toString(16).toUpperCase()} at offset ${pos} has length ` +
          `${length}, which runs past the end of the file`,
      );
      return walk;
    }
    parts.push({
      kind: 'segment',
      label: jpegLabel(bytes, marker, pos + 4),
      offset: pos,
      length: 2 + length,
      dataOffset: pos + 4,
      dataLength: length - 2,
      marker,
    });
    if (marker === 0xda) {
      const next = findMarkerAfterScan(bytes, end);
      if (next === -1) {
        fail(walk, 'JPEG image data is cut off (no end-of-image marker)');
        return walk;
      }
      if (next > end) {
        parts.push({
          kind: 'entropy',
          label: 'scan data',
          offset: end,
          length: next - end,
          dataOffset: end,
          dataLength: next - end,
        });
      }
      pos = next; // EOI, or another segment between progressive scans
    } else {
      pos = end;
    }
  }
  fail(walk, `Stopped after ${MAX_STRUCTURES} JPEG segments`);
  return walk;
}

// ---------------------------------------------------------------- PNG

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * PNG: 8-byte signature, then chunks [4-byte BE length][4-byte type][data][4-byte CRC].
 * @param {Uint8Array} bytes
 * @returns {Walk}
 */
export function walkPng(bytes) {
  const walk = emptyWalk('png');
  const { parts } = walk;
  if (bytes.length < 8 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
    fail(walk, 'PNG signature is missing');
    return walk;
  }
  parts.push({
    kind: 'signature',
    label: 'PNG signature',
    offset: 0,
    length: 8,
    dataOffset: 0,
    dataLength: 8,
  });

  let pos = 8;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos + 12 > bytes.length) {
      fail(walk, 'PNG ends before the IEND chunk');
      return walk;
    }
    const length = u32be(bytes, pos);
    const type = fourCC(bytes, pos + 4);
    const end = pos + 12 + length;
    if (end > bytes.length) {
      fail(walk, `PNG chunk "${type}" at offset ${pos} runs past the end of the file`);
      return walk;
    }
    parts.push({
      kind: 'chunk',
      label: `PNG:${type}`,
      type,
      offset: pos,
      length: 12 + length,
      dataOffset: pos + 8,
      dataLength: length,
    });
    if (type === 'IEND') {
      if (end < bytes.length) walk.trailer = { offset: end, length: bytes.length - end };
      return walk;
    }
    pos = end;
  }
  fail(walk, `Stopped after ${MAX_STRUCTURES} PNG chunks`);
  return walk;
}

// ---------------------------------------------------------------- WebP

/**
 * WebP: "RIFF" [4-byte LE size] "WEBP", then chunks [FourCC][4-byte LE size][data],
 * padded to an even length. The RIFF size counts everything after the first 8 bytes.
 * @param {Uint8Array} bytes
 * @returns {Walk}
 */
export function walkWebp(bytes) {
  const walk = emptyWalk('webp');
  const { parts } = walk;
  if (bytes.length < 12 || !hasAsciiAt(bytes, 0, 'RIFF') || !hasAsciiAt(bytes, 8, 'WEBP')) {
    fail(walk, 'Not a RIFF/WEBP file');
    return walk;
  }
  const riffEnd = 8 + u32le(bytes, 4);
  let limit = riffEnd;
  if (riffEnd < 12) {
    fail(walk, 'WebP RIFF size is too small');
    return walk;
  }
  if (riffEnd > bytes.length) {
    fail(walk, 'WebP RIFF size is larger than the file');
    limit = bytes.length;
  } else if (riffEnd < bytes.length) {
    walk.trailer = { offset: riffEnd, length: bytes.length - riffEnd };
  }
  parts.push({
    kind: 'header',
    label: 'RIFF header',
    offset: 0,
    length: 12,
    dataOffset: 12,
    dataLength: 0,
  });

  let pos = 12;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos >= limit) {
      if (count === 0) fail(walk, 'WebP file has no chunks');
      return walk;
    }
    if (pos + 8 > limit) {
      fail(walk, 'WebP chunk header is cut off');
      return walk;
    }
    const type = fourCC(bytes, pos);
    const size = u32le(bytes, pos + 4);
    const dataEnd = pos + 8 + size;
    if (dataEnd > limit) {
      fail(walk, `WebP chunk "${type}" at offset ${pos} runs past the end of the file`);
      return walk;
    }
    // Odd sizes are followed by one pad byte (when the file actually has it).
    const pad = size & 1 && dataEnd < limit ? 1 : 0;
    parts.push({
      kind: 'chunk',
      label: `WEBP:${type}`,
      type,
      offset: pos,
      length: 8 + size + pad,
      dataOffset: pos + 8,
      dataLength: size,
    });
    pos = dataEnd + (size & 1);
  }
  fail(walk, `Stopped after ${MAX_STRUCTURES} WebP chunks`);
  return walk;
}

/**
 * Walk any supported format. Never throws.
 * @param {Uint8Array} bytes
 * @param {string} type  detectType() result
 * @returns {Walk|null}  null for formats without a walker
 */
export function walk(bytes, type) {
  const walker =
    type === 'jpeg' ? walkJpeg : type === 'png' ? walkPng : type === 'webp' ? walkWebp : null;
  if (!walker) return null;
  try {
    return walker(bytes);
  } catch (err) {
    // Every read is bounds-checked; this is a last line of defence.
    const result = emptyWalk(/** @type {'jpeg'|'png'|'webp'} */ (type));
    fail(result, `Walker error: ${err instanceof Error ? err.message : String(err)}`);
    return result;
  }
}
