/**
 * Metadata reader: turns the bytes of an image into one normalized MetadataResult.
 *
 * Pure logic (no DOM). Input bytes are untrusted, so every step is guarded and
 * readMetadata() never throws. Nothing here touches the network: exifr is only ever
 * given bytes that are already in memory.
 */

import exifr from 'exifr';
import { detectType } from './filetype.js';
import { scanContainers } from './scan.js';
import { canonicalKey } from './fieldKeys.js';
import { sanitizeTiff } from './tiff.js';
import { formatDateText, formatGpsTime, formatValue } from './format.js';
import { MAX_INFLATED_BYTES, inflateCapped } from './inflate.js';

/**
 * @typedef {object} Field
 * @property {string} key      canonical name (see fieldKeys.js)
 * @property {string} rawKey   name as the source called it (XMP: "namespace:Name")
 * @property {unknown} value   raw value (strings, numbers, arrays, byte arrays…)
 * @property {string} display  short readable text
 * @property {string} source   'ifd0' | 'exif' | 'gps' | 'ifd1' | 'interop' | 'iptc' | 'xmp'
 *                             | 'jfif' | 'ihdr' | 'comment' | 'png-text' | 'png-time'
 */

/**
 * @typedef {object} GpsPosition
 * @property {number} latitude   decimal degrees, negative = south
 * @property {number} longitude  decimal degrees, negative = west
 * @property {number|null} altitude  metres, negative = below sea level
 */

/**
 * @typedef {object} MetadataResult
 * @property {boolean} ok           false only if nothing at all could be read
 * @property {import('./filetype.js').FileType} type
 * @property {number} fileSize
 * @property {boolean} malformed
 * @property {'unsupported'|'corrupt'|null} error
 * @property {Field[]} fields
 * @property {GpsPosition|null} gps
 * @property {boolean} hasThumbnail
 * @property {number} thumbnailBytes
 * @property {Uint8Array|null} thumbnailData  the embedded preview's bytes (only if <= 256 KB)
 * @property {number|null} orientation  EXIF orientation 1-8, null when absent
 * @property {string[]} containers
 * @property {{offset: number, length: number}|null} trailer
 * @property {string[]} notes
 */

/** Types exifr can open as a whole file. WebP and GIF are not among them. */
const EXIFR_FILE_TYPES = new Set(['jpeg', 'png', 'tiff', 'heic', 'avif']);

/** exifr block names that are not XMP namespaces. */
const TIFF_BLOCKS = new Set(['ifd0', 'exif', 'gps', 'ifd1', 'interop']);
const NON_XMP_BLOCKS = new Set([
  ...TIFF_BLOCKS,
  'iptc',
  'jfif',
  'ihdr',
  'icc',
  'makerNote',
  'userComment',
]);
const SKIPPED_BLOCKS = new Set(['errors', 'xmlns']);

/** exifr adds these to the gps block; they are computed, not tags in the file. */
const COMPUTED_GPS_KEYS = new Set(['latitude', 'longitude']);

/** Keys exifr reads from the PNG IHDR chunk. Anything else in its "ihdr" block is a
 *  tEXt chunk, which we read ourselves (with iTXt/zTXt) to avoid duplicates. */
const IHDR_KEYS = new Set([
  'ImageWidth',
  'ImageHeight',
  'BitDepth',
  'ColorType',
  'Compression',
  'Filter',
  'Interlace',
]);

const EXIFR_OPTIONS = {
  tiff: true,
  ifd0: true,
  exif: true,
  gps: true,
  ifd1: true,
  interop: false,
  xmp: true,
  iptc: true,
  icc: false,
  jfif: true,
  ihdr: true,
  makerNote: false, // huge vendor blobs; not useful to show
  userComment: true,
  multiSegment: true,
  mergeOutput: false,
  translateKeys: true,
  translateValues: true,
  // Keep raw values: revived dates become Date objects in local time, which would shift
  // the hours depending on the machine's time zone.
  reviveValues: false,
  sanitize: true,
};

const XMP_HEADER_LENGTH = 'http://ns.adobe.com/xap/1.0/\0'.length;
const MAX_TEXT_BYTES = 100_000; // longer text values are cut before decoding
const COMPRESSED_PLACEHOLDER = 'compressed text chunk';

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);
}

/** @param {unknown} err */
function errorText(err) {
  return err instanceof Error ? err.message : String(err);
}

/** Orientation text from exifr ("Rotate 90 CW") → number (6). */
const ORIENTATION_BY_TEXT = (() => {
  /** @type {Map<string, number>} */
  const map = new Map();
  const dict = exifr.tagValues?.get?.('ifd0')?.get?.(0x0112);
  if (dict) {
    for (const [num, text] of Object.entries(dict)) map.set(String(text), Number(num));
  }
  return map;
})();

/** @param {Uint8Array} bytes */
function latin1(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/** @param {Uint8Array} bytes */
function utf8(bytes) {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * Some values are stored as arrays but are really one value; normalize them so the
 * value compares as text (GPSTimeStamp [12, 32, 10] → "12:32:10").
 * @param {string} key
 * @param {unknown} value
 */
function normalizeValue(key, value) {
  if (key === 'GPSTimeStamp') return formatGpsTime(value) ?? value;
  return value;
}

/**
 * @param {string} source
 * @param {string} rawKey
 * @param {unknown} value
 * @param {string} [display]
 * @returns {import('./reader.js').Field}
 */
function makeField(source, rawKey, value, display) {
  const key = canonicalKey(source, rawKey);
  const normalized = normalizeValue(key, value);
  return {
    key,
    rawKey,
    value: normalized,
    display: display ?? formatValue(normalized, key),
    source,
  };
}

/**
 * Convert exifr's output (mergeOutput: false) into fields.
 * @param {Record<string, unknown>} output
 * @param {string[]} notes
 */
function fieldsFromExifr(output, notes) {
  /** @type {Field[]} */
  const fields = [];
  for (const [block, content] of Object.entries(output)) {
    if (block === 'errors') {
      const errors = Array.isArray(content) ? content : [content];
      for (const e of errors) notes.push(`exifr: ${errorText(e) || 'error while reading a block'}`);
      continue;
    }
    if (SKIPPED_BLOCKS.has(block)) continue;
    if (!isPlainObject(content)) {
      if (content !== undefined) fields.push(makeField(block, block, content));
      continue;
    }
    const isXmp = !NON_XMP_BLOCKS.has(block);
    const source = isXmp ? 'xmp' : block;
    for (const [name, value] of Object.entries(content)) {
      if (block === 'gps' && COMPUTED_GPS_KEYS.has(name)) continue;
      if (block === 'ihdr' && !IHDR_KEYS.has(name)) continue;
      fields.push(makeField(source, isXmp ? `${block}:${name}` : name, value));
    }
  }
  return fields;
}

/**
 * @param {Record<string, unknown>} output
 * @returns {GpsPosition|null}
 */
function gpsFromExifr(output) {
  const gps = output?.gps;
  if (!isPlainObject(gps)) return null;
  const { latitude, longitude } = gps;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

  let altitude = null;
  if (typeof gps.GPSAltitude === 'number' && Number.isFinite(gps.GPSAltitude)) {
    const ref = gps.GPSAltitudeRef;
    const refValue = ArrayBuffer.isView(ref) ? /** @type {Uint8Array} */ (ref)[0] : ref;
    altitude = refValue === 1 ? -gps.GPSAltitude : gps.GPSAltitude;
  }
  return { latitude, longitude, altitude };
}

/**
 * @param {Record<string, unknown>} output
 * @returns {number|null}
 */
function orientationFromExifr(output) {
  const ifd0 = output?.ifd0;
  if (!isPlainObject(ifd0) || ifd0.Orientation === undefined) return null;
  const value = ifd0.Orientation;
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  return ORIENTATION_BY_TEXT.get(String(value)) ?? null;
}

/** @param {Record<string, unknown>|undefined} output */
function hasTiffData(output) {
  if (!output) return false;
  return [...TIFF_BLOCKS].some((b) => isPlainObject(output[b]) && Object.keys(output[b]).length);
}

/** Larger embedded previews are only counted, not kept, so a huge one can't eat memory. */
export const MAX_THUMBNAIL_DATA_BYTES = 256 * 1024;

/**
 * @param {Uint8Array} data
 * @param {string[]} notes
 * @returns {Promise<{size: number, data: Uint8Array|null}>} size 0 if none
 */
async function readThumbnail(data, notes) {
  try {
    const thumb = await exifr.thumbnail(data);
    if (!thumb || !thumb.length) return { size: 0, data: null };
    const size = thumb.length;
    // new Uint8Array(view) always copies (Node's Buffer.slice() would not), so the result
    // doesn't keep the whole file's buffer alive.
    const kept = size <= MAX_THUMBNAIL_DATA_BYTES ? new Uint8Array(thumb) : null;
    return { size, data: kept };
  } catch (err) {
    notes.push(`Thumbnail could not be read: ${errorText(err)}`);
    return { size: 0, data: null };
  }
}

const EXIF_BLOCK_LABELS = new Set(['APP1:exif', 'PNG:eXIf', 'WEBP:EXIF']);

/** @param {Uint8Array} data */
function hasExifPrefix(data) {
  const prefix = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  return data.length >= 6 && prefix.every((b, i) => data[i] === b);
}

/** Remove an "Exif\0\0" prefix so the bytes start with the TIFF header. */
function stripExifPrefix(/** @type {Uint8Array} */ data) {
  return hasExifPrefix(data) ? data.subarray(6) : data;
}

/**
 * Give exifr a copy of the file in which impossible EXIF entries are neutralised
 * (see tiff.js). Damaged counts can otherwise make exifr loop for seconds.
 * @param {Uint8Array} bytes
 * @param {import('./filetype.js').FileType} type
 * @param {import('./scan.js').Block|undefined} exifBlock
 * @param {MetadataResult} result
 * @returns {Uint8Array}
 */
function guardedExifrInput(bytes, type, exifBlock, result) {
  let start;
  let end;
  if (type === 'tiff') {
    start = 0;
    end = bytes.length;
  } else if (exifBlock && (type === 'jpeg' || type === 'png')) {
    const data = blockData(bytes, exifBlock);
    start = exifBlock.dataOffset + (hasExifPrefix(data) ? 6 : 0);
    end = exifBlock.dataOffset + exifBlock.dataLength;
  } else {
    return bytes;
  }
  const copy = bytes.slice();
  const problems = sanitizeTiff(copy, start, end);
  if (!problems.length) return bytes;
  result.malformed = true;
  result.notes.push(...problems.map((p) => `Damaged EXIF: ${p} (skipped)`));
  return copy;
}

/**
 * Read a JPEG COM segment as text.
 * @param {Uint8Array} data
 */
function commentField(data) {
  const text = utf8(data.subarray(0, MAX_TEXT_BYTES)).replace(/\0+$/, '');
  return makeField('comment', 'COM', text, formatValue(text, 'Comment'));
}

/**
 * Inflate a compressed text chunk with the 100 KB cap (see inflate.js).
 * @param {Uint8Array} data  zlib data
 * @param {string[]} notes
 * @param {string} keyword
 * @returns {Promise<Uint8Array|null>} null when it can't be inflated
 */
async function inflateText(data, notes, keyword) {
  const result = await inflateCapped(data, MAX_INFLATED_BYTES);
  if (!result) {
    notes.push(`PNG text chunk "${keyword}" could not be decompressed`);
    return null;
  }
  if (result.truncated) {
    notes.push(`PNG text chunk "${keyword}" is longer than ${MAX_INFLATED_BYTES} bytes; cut`);
  }
  return result.bytes;
}

/**
 * Read a PNG text chunk (tEXt, zTXt or iTXt). Compressed text is inflated (at most
 * 100 KB); if that fails the field shows "compressed text chunk".
 * tEXt: keyword \0 text (Latin-1)
 * zTXt: keyword \0 method compressed-text (Latin-1)
 * iTXt: keyword \0 compressed-flag method language \0 translated-keyword \0 text (UTF-8)
 * @param {string} type
 * @param {Uint8Array} data
 * @param {string[]} notes
 * @returns {Promise<Field|null>}
 */
async function pngTextField(type, data, notes) {
  const nul = data.indexOf(0);
  if (nul < 1 || nul > 79) {
    notes.push(`PNG ${type} chunk has no valid keyword`);
    return null;
  }
  const keyword = latin1(data.subarray(0, nul));
  if (type === 'tEXt') {
    const text = latin1(data.subarray(nul + 1, nul + 1 + MAX_TEXT_BYTES));
    return makeField('png-text', keyword, text);
  }
  if (type === 'zTXt') {
    const inflated = await inflateText(data.subarray(nul + 2), notes, keyword);
    if (!inflated) return makeField('png-text', keyword, null, COMPRESSED_PLACEHOLDER);
    return makeField('png-text', keyword, latin1(inflated));
  }
  // iTXt
  const compressed = data[nul + 1] === 1;
  const langEnd = data.indexOf(0, nul + 3);
  const transEnd = langEnd === -1 ? -1 : data.indexOf(0, langEnd + 1);
  if (transEnd === -1) {
    notes.push(`PNG iTXt chunk "${keyword}" is cut off`);
    return null;
  }
  let body = data.subarray(transEnd + 1);
  if (compressed) {
    const inflated = await inflateText(body, notes, keyword);
    if (!inflated) return makeField('png-text', keyword, null, COMPRESSED_PLACEHOLDER);
    body = inflated;
  }
  return makeField('png-text', keyword, utf8(body.subarray(0, MAX_TEXT_BYTES)));
}

/**
 * PNG tIME: year (2 bytes BE), month, day, hour, minute, second.
 * @param {Uint8Array} data
 * @returns {Field|null}
 */
function pngTimeField(data) {
  if (data.length !== 7) return null;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const year = (data[0] << 8) | data[1];
  const iso = `${year}-${pad(data[2])}-${pad(data[3])}T${pad(data[4])}:${pad(data[5])}:${pad(data[6])}`;
  return makeField('png-time', 'tIME', iso, formatDateText(iso));
}

/**
 * @param {Uint8Array} bytes
 * @param {import('./scan.js').Block} block
 */
function blockData(bytes, block) {
  return bytes.subarray(block.dataOffset, block.dataOffset + block.dataLength);
}

/** @param {unknown} input @returns {Uint8Array} */
function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input))
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array(0);
}

/**
 * Read all metadata from an image. Never throws.
 *
 * @param {Uint8Array|ArrayBuffer} input
 * @returns {Promise<MetadataResult>}
 */
export async function readMetadata(input) {
  const bytes = toBytes(input);
  const type = detectType(bytes);
  /** @type {MetadataResult} */
  const result = {
    ok: true,
    type,
    fileSize: bytes.length,
    malformed: false,
    error: null,
    fields: [],
    gps: null,
    hasThumbnail: false,
    thumbnailBytes: 0,
    thumbnailData: null,
    orientation: null,
    containers: [],
    trailer: null,
    notes: [],
  };

  if (type === 'unknown') {
    result.ok = false;
    result.error = 'unsupported';
    return result;
  }

  try {
    await readInto(bytes, type, result);
  } catch (err) {
    // Last line of defence: everything inside is guarded, but bad input must never crash.
    result.malformed = true;
    result.notes.push(`Reader error: ${errorText(err)}`);
  }

  if (result.malformed && result.fields.length === 0 && !result.gps) {
    result.ok = false;
    result.error = 'corrupt';
  }
  return result;
}

/**
 * @param {Uint8Array} bytes
 * @param {import('./filetype.js').FileType} type
 * @param {MetadataResult} result
 */
async function readInto(bytes, type, result) {
  const { notes } = result;

  // 1. Structure
  const scan = scanContainers(bytes, type);
  result.containers = scan.containers;
  result.trailer = scan.trailer;
  result.malformed = scan.malformed;
  notes.push(...scan.notes);

  const exifBlock = scan.blocks.find((b) => EXIF_BLOCK_LABELS.has(b.label));

  // 2. exifr on the whole file
  /** @type {Record<string, unknown>} */
  let output = {};
  if (EXIFR_FILE_TYPES.has(type)) {
    const input = guardedExifrInput(bytes, type, exifBlock, result);
    try {
      output = (await exifr.parse(input, EXIFR_OPTIONS)) ?? {};
    } catch (err) {
      result.malformed = true;
      notes.push(`exifr could not read the file: ${errorText(err)}`);
    }
    if (isPlainObject(output) && output.errors) result.malformed = true;
    result.fields.push(...fieldsFromExifr(output, notes));
    result.gps = gpsFromExifr(output);
    result.orientation = orientationFromExifr(output);
    const thumb = await readThumbnail(input, notes);
    result.thumbnailBytes = thumb.size;
    result.thumbnailData = thumb.data;
  } else {
    notes.push(`exifr cannot open ${type} files directly; reading the raw blocks instead`);
  }

  // 3. Fallback: raw EXIF blocks exifr did not read (WebP EXIF, damaged files)
  if (!hasTiffData(output) && exifBlock) {
    const tiff = stripExifPrefix(blockData(bytes, exifBlock)).slice();
    const problems = sanitizeTiff(tiff);
    if (problems.length && type === 'webp') {
      // For JPEG/PNG these were already reported by guardedExifrInput().
      result.malformed = true;
      notes.push(...problems.map((p) => `Damaged EXIF: ${p} (skipped)`));
    }
    try {
      const fallback = (await exifr.parse(tiff, EXIFR_OPTIONS)) ?? {};
      result.fields.push(...fieldsFromExifr(fallback, notes));
      result.gps ??= gpsFromExifr(fallback);
      result.orientation ??= orientationFromExifr(fallback);
      if (!result.thumbnailBytes) {
        const thumb = await readThumbnail(tiff, notes);
        result.thumbnailBytes = thumb.size;
        result.thumbnailData = thumb.data;
      }
      notes.push(`EXIF read directly from the raw ${exifBlock.label} block`);
    } catch (err) {
      result.malformed = true;
      notes.push(`Raw ${exifBlock.label} block could not be read: ${errorText(err)}`);
    }
  }

  // 4. Fallback: raw XMP blocks exifr did not read (WebP "XMP " chunk)
  if (!result.fields.some((f) => f.source === 'xmp')) {
    const xmpBlock = scan.blocks.find((b) => b.label === 'APP1:xmp' || b.label === 'WEBP:XMP ');
    const xmpParser = exifr.segmentParsers?.get?.('xmp');
    if (xmpBlock && xmpParser?.parse) {
      let data = blockData(bytes, xmpBlock);
      if (xmpBlock.label === 'APP1:xmp') data = data.subarray(XMP_HEADER_LENGTH);
      try {
        const parsed = xmpParser.parse(utf8(data.subarray(0, 10 * MAX_TEXT_BYTES)));
        if (isPlainObject(parsed)) {
          result.fields.push(...fieldsFromExifr(parsed, notes));
          notes.push(`XMP read directly from the raw ${xmpBlock.label} block`);
        }
      } catch (err) {
        notes.push(`Raw ${xmpBlock.label} block could not be read: ${errorText(err)}`);
      }
    }
  }

  // 5. Text we read ourselves: JPEG comments and PNG text/time chunks
  for (const block of scan.blocks) {
    const data = blockData(bytes, block);
    let field = null;
    if (block.label === 'COM') field = commentField(data);
    else if (block.label === 'PNG:tEXt') field = await pngTextField('tEXt', data, notes);
    else if (block.label === 'PNG:zTXt') field = await pngTextField('zTXt', data, notes);
    else if (block.label === 'PNG:iTXt') field = await pngTextField('iTXt', data, notes);
    else if (block.label === 'PNG:tIME') field = pngTimeField(data);
    if (field) result.fields.push(field);
  }

  result.hasThumbnail = result.thumbnailBytes > 0;
}
