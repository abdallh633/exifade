/**
 * Shared pieces for the format strippers: the output builder and the human-readable
 * descriptions of what was removed or kept (the UI shows these in Step 07).
 */

import { StripError } from './errors.js';

/**
 * @typedef {object} RemovedItem
 * @property {string} label        container label, same style as scanContainers ('APP1:exif')
 * @property {number} bytes        how many bytes were removed
 * @property {string} description  what it was, for people
 */

/**
 * @typedef {object} KeptItem
 * @property {string} label
 * @property {string} reason  why it was kept
 */

/**
 * @typedef {object} FormatStripResult
 * @property {Uint8Array} bytes
 * @property {RemovedItem[]} removed
 * @property {KeptItem[]} kept
 * @property {string[]} warnings
 * @property {boolean} [partial]  true when a damaged file was salvaged (JPEG only)
 */

/**
 * @typedef {object} FormatStripOptions
 * @property {boolean} keepOrientation
 * @property {boolean} keepColorProfile
 * @property {number|null} orientation  1-8 from the reader, or null
 */

/**
 * Collects slices of the input (subarray views, no copying) plus a few new bytes, and
 * copies everything once at the end. Fast for 20 MB photos.
 */
export class OutputBuilder {
  constructor() {
    /** @type {Uint8Array[]} */
    this.pieces = [];
    this.length = 0;
  }

  /** @param {Uint8Array} piece */
  push(piece) {
    if (piece.length === 0) return;
    this.pieces.push(piece);
    this.length += piece.length;
  }

  /** @returns {Uint8Array} a new array, never a view into the input */
  toBytes() {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const piece of this.pieces) {
      out.set(piece, at);
      at += piece.length;
    }
    return out;
  }
}

/** Reasons for things kept on purpose. */
export const KEEP_REASONS = Object.freeze({
  orientation: 'Keeps the photo upright (rotation value only)',
  icc: 'Colour profile keeps colours accurate',
  jfif: 'Basic JFIF header (version and pixel density, no personal data)',
  adobe: 'Adobe colour-transform marker, needed for correct colours in CMYK JPEGs',
  pngColour: 'Colour or display information needed to show the image correctly',
  pngAnimation: 'Animation data (part of the image)',
});

/** Descriptions of removed containers, by label. */
const DESCRIPTIONS = new Map([
  ['APP1:exif', 'EXIF metadata (camera, GPS, dates…)'],
  ['APP1:xmp', 'XMP metadata (editing history, creator, descriptions)'],
  ['APP1', 'Other APP1 data (e.g. extended XMP)'],
  ['APP2:icc', 'Colour profile (removed because "keep colour profile" is off)'],
  ['APP13:iptc', 'IPTC / Photoshop metadata (captions, names, places)'],
  ['COM', 'Text comment'],
  ['trailer', 'Hidden data after the end of the image'],
  ['PNG:tEXt', 'Text metadata'],
  ['PNG:zTXt', 'Compressed text metadata'],
  ['PNG:iTXt', 'International text metadata'],
  ['PNG:eXIf', 'EXIF metadata (camera, GPS, dates…)'],
  ['PNG:tIME', 'Last-modified time'],
  ['PNG:iCCP', 'Colour profile (removed because "keep colour profile" is off)'],
  ['WEBP:EXIF', 'EXIF metadata (camera, GPS, dates…)'],
  ['WEBP:XMP ', 'XMP metadata (editing history, creator, descriptions)'],
  ['WEBP:ICCP', 'Colour profile (removed because "keep colour profile" is off)'],
]);

/**
 * @param {string} label
 * @returns {string}
 */
export function describeRemoved(label) {
  const known = DESCRIPTIONS.get(label);
  if (known) return known;
  if (/^APP\d+/.test(label)) return `Application data (${label})`;
  if (label.startsWith('PNG:')) return `Unknown PNG chunk "${label.slice(4)}"`;
  if (label.startsWith('WEBP:')) return `Unknown WebP chunk "${label.slice(5).trim()}"`;
  return 'Metadata';
}

/**
 * @param {RemovedItem[]} removed
 * @param {string} label
 * @param {number} bytes
 * @param {string} [description]
 */
export function addRemoved(removed, label, bytes, description = describeRemoved(label)) {
  removed.push({ label, bytes, description });
}

/**
 * Add a kept item once per label.
 * @param {KeptItem[]} kept
 * @param {string} label
 * @param {string} reason
 */
export function addKept(kept, label, reason) {
  if (!kept.some((k) => k.label === label)) kept.push({ label, reason });
}

/**
 * Throw StripError('malformed') when the walker found a broken structure.
 * @param {import('../walk.js').Walk} walk
 */
export function requireWellFormed(walk) {
  if (walk.malformed) {
    throw new StripError('malformed', walk.notes[0] ?? `Damaged ${walk.format.toUpperCase()} file`);
  }
}

/** Whether the options ask for an orientation tag to be written (2-8; 1 is the default). */
export const wantsOrientation = (/** @type {FormatStripOptions} */ options) =>
  options.keepOrientation &&
  Number.isInteger(options.orientation) &&
  /** @type {number} */ (options.orientation) >= 2 &&
  /** @type {number} */ (options.orientation) <= 8;
