/**
 * File anatomy: what a file is made of, in file order, built from the format walkers
 * (walk.js). The UI draws it as a bar with segment widths proportional to bytes.
 *
 * Pure functions, no DOM. Never throws on bad input: unknown or unwalkable files give
 * `null`, and damaged files give whatever the walker could account for.
 */

import { detectType } from './filetype.js';
import { SEVERITIES } from './risk.js';
import { hasAsciiAt, isJpegMetadataMarker, walk } from './walk.js';

/**
 * What a segment is. 'image' and 'structure' are the picture and the file's own
 * framing; the rest are metadata blocks, and 'trailer' is data after the image end.
 * @typedef {'image'|'structure'|'exif'|'thumbnail'|'xmp'|'iptc'|'icc'|'jfif'|'comment'|'text'|'other'|'trailer'} BlockKind
 */

/**
 * @typedef {object} Segment
 * @property {BlockKind} block
 * @property {number} offset  start in the file
 * @property {number} length  bytes
 * @property {string[]} labels  walker labels merged into this segment ('APP1:exif', …)
 */

/**
 * @typedef {object} Anatomy
 * @property {'jpeg'|'png'|'webp'} format
 * @property {number} total  file size in bytes
 * @property {Segment[]} segments  contiguous, in file order, covering every byte
 * @property {boolean} malformed
 */

/** Human names for the legend, the tooltip and the screen-reader table. */
export const BLOCK_NAMES = /** @type {Record<BlockKind, string>} */ ({
  image: 'Image data',
  structure: 'File structure',
  exif: 'EXIF',
  thumbnail: 'Thumbnail',
  xmp: 'XMP',
  iptc: 'IPTC',
  icc: 'Colour profile',
  jfif: 'JFIF header',
  comment: 'Comment',
  text: 'Text chunks',
  other: 'Other metadata',
  trailer: 'Trailer',
});

/** Blocks that hold the picture or frame it; never metadata. */
export const NEUTRAL_BLOCKS = new Set(['image', 'structure']);

const PNG_STRUCTURE = new Set([
  'IHDR',
  'PLTE',
  'IEND',
  'tRNS',
  'gAMA',
  'cHRM',
  'sRGB',
  'sBIT',
  'pHYs',
  'bKGD',
  'acTL',
  'fcTL',
]);
const PNG_IMAGE = new Set(['IDAT', 'fdAT']);
const WEBP_IMAGE = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANMF']);
const WEBP_STRUCTURE = new Set(['VP8X', 'ANIM']);

/** @type {Record<string, BlockKind>} */
const JPEG_METADATA = {
  'APP1:exif': 'exif',
  'APP1:xmp': 'xmp',
  'APP2:icc': 'icc',
  'APP13:iptc': 'iptc',
  APP0: 'jfif',
  COM: 'comment',
};

/** @type {Record<string, BlockKind>} */
const CHUNK_METADATA = {
  eXIf: 'exif',
  EXIF: 'exif',
  iCCP: 'icc',
  ICCP: 'icc',
  XMP: 'xmp',
  'XMP ': 'xmp',
  tEXt: 'text',
  zTXt: 'text',
  iTXt: 'text',
  tIME: 'text',
};

/**
 * @param {Uint8Array} bytes
 * @param {import('./walk.js').Part} part
 * @returns {BlockKind}
 */
export function classifyPart(bytes, part) {
  if (part.kind === 'entropy') return 'image';
  if (part.kind === 'segment') {
    if (!isJpegMetadataMarker(/** @type {number} */ (part.marker))) return 'structure';
    return JPEG_METADATA[part.label] ?? 'other';
  }
  if (part.kind === 'chunk') {
    const type = /** @type {string} */ (part.type);
    const isPng = part.label.startsWith('PNG:');
    if (isPng && PNG_IMAGE.has(type)) return 'image';
    if (isPng && PNG_STRUCTURE.has(type)) return 'structure';
    if (!isPng && WEBP_IMAGE.has(type)) return 'image';
    if (!isPng && WEBP_STRUCTURE.has(type)) return 'structure';
    if (type === 'iTXt' && hasAsciiAt(bytes, part.dataOffset, 'XML:com.adobe.xmp\0')) return 'xmp';
    return CHUNK_METADATA[type] ?? 'other';
  }
  return 'structure';
}

/**
 * The anatomy of a file, or null when its format can't be walked (HEIC, GIF, unknown…).
 *
 * @param {Uint8Array} bytes
 * @param {object} [options]
 * @param {string} [options.type]  detectType() result; detected when left out
 * @param {number} [options.thumbnailBytes]  size of the EXIF thumbnail, shown as its own
 *   segment at the end of the EXIF block (where cameras put it)
 * @returns {Anatomy|null}
 */
export function buildAnatomy(bytes, { type, thumbnailBytes = 0 } = {}) {
  const format = type ?? detectType(bytes);
  const layout = walk(bytes, format);
  if (!layout) return null;
  /** @type {Segment[]} */
  const segments = [];
  const push = (/** @type {BlockKind} */ block, offset, length, label) => {
    if (length <= 0) return;
    const last = segments[segments.length - 1];
    if (last && last.block === block && last.offset + last.length === offset) {
      last.length += length;
      if (!last.labels.includes(label)) last.labels.push(label);
    } else {
      segments.push({ block, offset, length, labels: [label] });
    }
  };
  let thumbLeft = thumbnailBytes > 0 ? thumbnailBytes : 0;
  for (const part of layout.parts) {
    const block = classifyPart(bytes, part);
    if (block === 'exif' && thumbLeft > 0 && thumbLeft < part.length) {
      const head = part.length - thumbLeft;
      push('exif', part.offset, head, part.label);
      push('thumbnail', part.offset + head, thumbLeft, part.label);
      thumbLeft = 0;
    } else {
      push(block, part.offset, part.length, part.label);
    }
  }
  // Bytes the walker could not account for (a damaged file): show them as unknown data.
  const last = segments[segments.length - 1];
  const end = last ? last.offset + last.length : 0;
  const imageEnd = layout.trailer ? layout.trailer.offset : bytes.length;
  if (end < imageEnd) push('other', end, imageEnd - end, 'unparsed');
  if (layout.trailer) push('trailer', layout.trailer.offset, layout.trailer.length, 'trailer');
  return {
    format: layout.format,
    total: bytes.length,
    segments,
    malformed: layout.malformed,
  };
}

/** Field sources (reader.js) → the block that stores them. */
const SOURCE_BLOCKS = /** @type {Record<string, BlockKind>} */ ({
  ifd0: 'exif',
  exif: 'exif',
  gps: 'exif',
  ifd1: 'exif',
  interop: 'exif',
  iptc: 'iptc',
  xmp: 'xmp',
  comment: 'comment',
  'png-text': 'text',
  'png-time': 'text',
});

/**
 * The most serious finding stored in each block, so the bar can colour risky blocks.
 * Blocks without a finding are left out.
 *
 * @param {import('./risk.js').RiskReport|null|undefined} report
 * @param {import('./reader.js').Field[]} [fields]
 * @returns {Partial<Record<BlockKind, import('./risk.js').Severity>>}
 */
export function blockSeverities(report, fields = []) {
  /** @type {Partial<Record<BlockKind, import('./risk.js').Severity>>} */
  const out = {};
  const raise = (/** @type {BlockKind} */ block, /** @type {any} */ severity) => {
    const current = out[block];
    if (!current || SEVERITIES.indexOf(severity) > SEVERITIES.indexOf(current)) {
      out[block] = severity;
    }
  };
  for (const finding of report?.findings ?? []) {
    if (finding.id === 'embedded-thumbnail') raise('thumbnail', finding.severity);
    if (finding.id === 'hidden-trailer') raise('trailer', finding.severity);
    const keys = new Set(finding.matchedFields ?? []);
    // The GPS rule is a flag (no matched fields): the position lives in the latitude and
    // longitude fields, wherever they came from (EXIF GPS IFD or XMP).
    if (finding.id === 'gps-location') {
      for (const key of ['GPSLatitude', 'GPSLongitude']) keys.add(key);
    }
    for (const field of fields) {
      const block = SOURCE_BLOCKS[field.source];
      if (block && keys.has(field.key)) raise(block, finding.severity);
    }
  }
  return out;
}

/**
 * Bar widths in percent, proportional to `lengths`, with every non-empty segment at
 * least `minPercent` wide so tiny blocks stay visible and clickable. Sums to 100
 * (when anything is non-empty). Empty segments get 0.
 *
 * @param {number[]} lengths
 * @param {number} [minPercent]
 * @returns {number[]}
 */
export function segmentWidths(lengths, minPercent = 1.5) {
  const sizes = lengths.map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
  const live = sizes.filter((n) => n > 0).length;
  if (!live) return sizes.map(() => 0);
  const floor = Math.min(minPercent, 100 / live);
  /** @type {boolean[]} */
  const pinned = sizes.map(() => false);
  // Pin the smallest segments to the floor until the rest, scaled, all clear it.
  for (let round = 0; round < sizes.length; round++) {
    const free = sizes.reduce((sum, n, i) => (pinned[i] ? sum : sum + n), 0);
    const room = 100 - floor * pinned.filter(Boolean).length;
    let changed = false;
    sizes.forEach((n, i) => {
      if (n > 0 && !pinned[i] && (n / free) * room < floor) {
        pinned[i] = true;
        changed = true;
      }
    });
    if (!changed) {
      return sizes.map((n, i) => {
        if (!n) return 0;
        return pinned[i] ? floor : (n / free) * room;
      });
    }
  }
  return sizes.map((n) => (n ? 100 / live : 0));
}
