/**
 * Container scanner: walks the structure of a JPEG, PNG or WebP file and lists the
 * metadata containers in it, without decoding any metadata.
 *
 * Input files are untrusted. Every read is bounds-checked, loops are capped, and bad
 * input sets `malformed: true` instead of throwing.
 */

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

export const MAX_STRUCTURES = 10000;

const PNG_IMAGE_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
const WEBP_IMAGE_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF']);

const XMP_NAMESPACE = 'http://ns.adobe.com/xap/1.0/\0';

/** @param {Uint8Array} b @param {number} o */
const u16be = (b, o) => (b[o] << 8) | b[o + 1];
/** @param {Uint8Array} b @param {number} o */
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
/** @param {Uint8Array} b @param {number} o */
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {string} text  ASCII (may contain \0)
 */
function hasAsciiAt(bytes, offset, text) {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** @param {Uint8Array} bytes @param {number} offset */
function fourCC(bytes, offset) {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

/** @returns {ScanResult} */
function emptyResult() {
  return { containers: [], blocks: [], trailer: null, malformed: false, notes: [] };
}

/**
 * @param {ScanResult} result
 * @param {string} label
 * @param {number} offset
 * @param {number} length
 * @param {number} dataOffset
 * @param {number} dataLength
 */
function addBlock(result, label, offset, length, dataOffset, dataLength) {
  result.containers.push(label);
  result.blocks.push({ label, offset, length, dataOffset, dataLength });
}

/**
 * Name a JPEG APPn/COM segment by what its payload starts with.
 * @param {Uint8Array} bytes
 * @param {number} marker  second marker byte (0xE0-0xEF or 0xFE)
 * @param {number} dataOffset
 */
function jpegLabel(bytes, marker, dataOffset) {
  if (marker === 0xfe) return 'COM';
  if (marker === 0xe1 && hasAsciiAt(bytes, dataOffset, 'Exif\0\0')) return 'APP1:exif';
  if (marker === 0xe1 && hasAsciiAt(bytes, dataOffset, XMP_NAMESPACE)) return 'APP1:xmp';
  if (marker === 0xe2 && hasAsciiAt(bytes, dataOffset, 'ICC_PROFILE\0')) return 'APP2:icc';
  if (marker === 0xed && hasAsciiAt(bytes, dataOffset, 'Photoshop 3.0\0')) return 'APP13:iptc';
  return `APP${marker - 0xe0}`;
}

/**
 * Find the next real marker inside entropy-coded scan data.
 * In scan data a literal 0xFF is written as FF 00, and FF D0-D7 are restart markers,
 * so the first FF followed by anything else is the next marker.
 * @param {Uint8Array} bytes
 * @param {number} from
 * @returns {number} offset of the 0xFF, or -1
 */
function findMarkerAfterScan(bytes, from) {
  for (let i = from; i + 1 < bytes.length; i++) {
    if (bytes[i] !== 0xff) continue;
    const next = bytes[i + 1];
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) continue;
    return i;
  }
  return -1;
}

/**
 * JPEG: FF D8, then segments FF xx [2-byte big-endian length incl. itself][data]
 * until EOI (FF D9). SOS (FF DA) is followed by entropy-coded data.
 * @param {Uint8Array} bytes
 * @param {ScanResult} result
 */
function scanJpeg(bytes, result) {
  let pos = 2;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos + 2 > bytes.length) {
      result.malformed = true;
      result.notes.push('JPEG ends before the end-of-image marker');
      return;
    }
    if (bytes[pos] !== 0xff) {
      result.malformed = true;
      result.notes.push(`Expected a JPEG marker at offset ${pos}`);
      return;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xff) {
      pos += 1; // fill byte before a marker
      continue;
    }
    if (marker === 0xd9) {
      const end = pos + 2;
      if (end < bytes.length) result.trailer = { offset: end, length: bytes.length - end };
      return;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2; // standalone markers have no length field
      continue;
    }
    if (pos + 4 > bytes.length) {
      result.malformed = true;
      result.notes.push('JPEG segment header is cut off');
      return;
    }
    const length = u16be(bytes, pos + 2);
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) {
      result.malformed = true;
      result.notes.push(
        `JPEG segment FF${marker.toString(16).toUpperCase()} at offset ${pos} has length ` +
          `${length}, which runs past the end of the file`,
      );
      return;
    }
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      addBlock(result, jpegLabel(bytes, marker, pos + 4), pos, 2 + length, pos + 4, length - 2);
    }
    if (marker === 0xda) {
      const next = findMarkerAfterScan(bytes, end);
      if (next === -1) {
        result.malformed = true;
        result.notes.push('JPEG image data is cut off (no end-of-image marker)');
        return;
      }
      pos = next; // EOI, or another segment between progressive scans
    } else {
      pos = end;
    }
  }
  result.malformed = true;
  result.notes.push(`Stopped after ${MAX_STRUCTURES} JPEG segments`);
}

/**
 * PNG: 8-byte signature, then chunks [4-byte BE length][4-byte type][data][4-byte CRC].
 * @param {Uint8Array} bytes
 * @param {ScanResult} result
 */
function scanPng(bytes, result) {
  let pos = 8;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos + 12 > bytes.length) {
      result.malformed = true;
      result.notes.push('PNG ends before the IEND chunk');
      return;
    }
    const length = u32be(bytes, pos);
    const type = fourCC(bytes, pos + 4);
    const end = pos + 12 + length;
    if (end > bytes.length) {
      result.malformed = true;
      result.notes.push(`PNG chunk "${type}" at offset ${pos} runs past the end of the file`);
      return;
    }
    if (!PNG_IMAGE_CHUNKS.has(type))
      addBlock(result, `PNG:${type}`, pos, 12 + length, pos + 8, length);
    if (type === 'IEND') {
      if (end < bytes.length) result.trailer = { offset: end, length: bytes.length - end };
      return;
    }
    pos = end;
  }
  result.malformed = true;
  result.notes.push(`Stopped after ${MAX_STRUCTURES} PNG chunks`);
}

/**
 * WebP: "RIFF" [4-byte LE size] "WEBP", then chunks [FourCC][4-byte LE size][data],
 * padded to an even length. The RIFF size counts everything after the first 8 bytes.
 * @param {Uint8Array} bytes
 * @param {ScanResult} result
 */
function scanWebp(bytes, result) {
  const riffEnd = 8 + u32le(bytes, 4);
  let limit = riffEnd;
  if (riffEnd < 12) {
    result.malformed = true;
    result.notes.push('WebP RIFF size is too small');
    return;
  }
  if (riffEnd > bytes.length) {
    result.malformed = true;
    result.notes.push('WebP RIFF size is larger than the file');
    limit = bytes.length;
  } else if (riffEnd < bytes.length) {
    result.trailer = { offset: riffEnd, length: bytes.length - riffEnd };
  }

  let pos = 12;
  for (let count = 0; count < MAX_STRUCTURES; count++) {
    if (pos >= limit) {
      if (count === 0) {
        result.malformed = true;
        result.notes.push('WebP file has no chunks');
      }
      return;
    }
    if (pos + 8 > limit) {
      result.malformed = true;
      result.notes.push('WebP chunk header is cut off');
      return;
    }
    const type = fourCC(bytes, pos);
    const size = u32le(bytes, pos + 4);
    const dataEnd = pos + 8 + size;
    if (dataEnd > limit) {
      result.malformed = true;
      result.notes.push(`WebP chunk "${type}" at offset ${pos} runs past the end of the file`);
      return;
    }
    if (!WEBP_IMAGE_CHUNKS.has(type))
      addBlock(result, `WEBP:${type}`, pos, 8 + size, pos + 8, size);
    pos = dataEnd + (size & 1);
  }
  result.malformed = true;
  result.notes.push(`Stopped after ${MAX_STRUCTURES} WebP chunks`);
}

/**
 * List the metadata containers in a file. Never throws.
 *
 * @param {Uint8Array} bytes
 * @param {string} type  result of detectType()
 * @returns {ScanResult}
 */
export function scanContainers(bytes, type) {
  const result = emptyResult();
  try {
    if (type === 'jpeg') scanJpeg(bytes, result);
    else if (type === 'png') scanPng(bytes, result);
    else if (type === 'webp') scanWebp(bytes, result);
    else if (type !== 'unknown') result.notes.push(`Container scan is not supported for ${type}`);
  } catch (err) {
    // Every read above is bounds-checked; this is a last line of defence.
    result.malformed = true;
    result.notes.push(`Scanner error: ${err instanceof Error ? err.message : String(err)}`);
  }
  return result;
}
