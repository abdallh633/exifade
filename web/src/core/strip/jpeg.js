/**
 * Lossless JPEG stripper: copies the image segments and compressed scan data
 * byte-for-byte and leaves out the metadata segments. Nothing is decoded or
 * re-compressed, so not one pixel changes.
 *
 * Keep / drop (see docs/FORMAT_NOTES.md for the reasons):
 *   SOI DQT SOFn DHT DAC DRI SOS+scan data RSTn EOI ... keep (the image itself)
 *   APP0 "JFIF\0"  keep; rewritten without its thumbnail if it has one
 *   APP0 "JFXX\0"  drop (JFIF extension = a thumbnail)
 *   APP1           drop (EXIF, XMP, extended XMP, anything)
 *   APP2 ICC       keep if keepColorProfile
 *   APP2 other     drop (MPF index points at images in the trailer, FlashPix…)
 *   APP3-APP13     drop (incl. APP13 Photoshop/IPTC)
 *   APP14 "Adobe"  keep (colour transform for CMYK/YCCK)
 *   APP15, COM     drop
 *   trailer        drop (motion-photo video, extra images, hidden data)
 *
 * Salvage: a JPEG that breaks only after the first SOS (cut-off scan data, no EOI) still
 * has a complete, in-bounds header. Its metadata is removed the normal way, the rest of
 * the file is copied as it is, and an EOI is added so viewers show the partial picture.
 */

import { hasAsciiAt, walkJpeg } from '../walk.js';
import {
  KEEP_REASONS,
  OutputBuilder,
  addKept,
  addRemoved,
  requireWellFormed,
  wantsOrientation,
} from './common.js';
import { buildOrientationApp1, minimalOrientationValue } from './orientation.js';

export const SALVAGE_WARNING =
  'This file was already damaged. Its hidden data was removed, but the picture itself was incomplete before cleaning.';

const EOI = Uint8Array.of(0xff, 0xd9);

const JFIF_HEADER_LENGTH = 14; // "JFIF\0" + version(2) + units(1) + density(4) + thumb size(2)

/**
 * @typedef {{ action: 'keep', keptLabel?: string, reason?: string }
 *   | { action: 'drop', label: string, description?: string }
 *   | { action: 'rewrite', bytes: Uint8Array, removedLabel: string, removedBytes: number,
 *       description: string, keptLabel: string, reason: string }} Decision
 */

/**
 * The 18-byte APP0 JFIF segment without its thumbnail: same version, units and density.
 * @param {Uint8Array} data  the original APP0 payload (at least 14 bytes)
 */
function jfifWithoutThumbnail(data) {
  const out = new Uint8Array(4 + JFIF_HEADER_LENGTH);
  out.set([0xff, 0xe0, 0x00, 2 + JFIF_HEADER_LENGTH]);
  out.set(data.subarray(0, 12), 4); // up to and including the Y density
  // Thumbnail width and height stay 0 (no thumbnail data follows).
  return out;
}

/**
 * Decide what to do with one walker part.
 * @param {Uint8Array} bytes
 * @param {import('../walk.js').Part} part
 * @param {import('./common.js').FormatStripOptions} options
 * @returns {Decision}
 */
function decide(bytes, part, options) {
  if (part.kind !== 'segment') return { action: 'keep' };
  const marker = /** @type {number} */ (part.marker);
  const data = bytes.subarray(part.dataOffset, part.dataOffset + part.dataLength);

  if (marker === 0xe0) {
    if (hasAsciiAt(data, 0, 'JFXX\0')) {
      return {
        action: 'drop',
        label: 'APP0',
        description: 'JFIF extension with an embedded thumbnail',
      };
    }
    if (!hasAsciiAt(data, 0, 'JFIF\0')) return { action: 'drop', label: 'APP0' };
    if (data.length < JFIF_HEADER_LENGTH) {
      return { action: 'drop', label: 'APP0', description: 'Damaged JFIF header' };
    }
    const hasThumbnail = data[12] !== 0 || data[13] !== 0 || data.length > JFIF_HEADER_LENGTH;
    if (!hasThumbnail) return { action: 'keep', keptLabel: 'APP0', reason: KEEP_REASONS.jfif };
    const rewritten = jfifWithoutThumbnail(data);
    return {
      action: 'rewrite',
      bytes: rewritten,
      removedLabel: 'APP0',
      removedBytes: part.length - rewritten.length,
      description: 'Thumbnail inside the JFIF header',
      keptLabel: 'APP0',
      reason: KEEP_REASONS.jfif,
    };
  }
  if (marker === 0xe2) {
    if (part.label === 'APP2:icc' && options.keepColorProfile) {
      return { action: 'keep', keptLabel: 'APP2:icc', reason: KEEP_REASONS.icc };
    }
    if (hasAsciiAt(data, 0, 'MPF\0')) {
      return {
        action: 'drop',
        label: 'APP2',
        description: 'Multi-picture index (points to extra images)',
      };
    }
    return { action: 'drop', label: part.label };
  }
  if (marker === 0xee) {
    if (hasAsciiAt(data, 0, 'Adobe'))
      return { action: 'keep', keptLabel: 'APP14', reason: KEEP_REASONS.adobe };
    return { action: 'drop', label: 'APP14' };
  }
  if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe)
    return { action: 'drop', label: part.label };
  return { action: 'keep' }; // DQT, SOFn, DHT, DAC, DRI, SOS, …
}

/**
 * Is this part an orientation-only APP1 we wrote earlier, with the wanted value?
 * @param {Uint8Array} bytes
 * @param {import('../walk.js').Part} part
 * @param {number} orientation
 */
function isOwnOrientationApp1(bytes, part, orientation) {
  if (part.label !== 'APP1:exif' || part.dataLength !== 32) return false;
  const tiff = bytes.subarray(part.dataOffset + 6, part.dataOffset + 32);
  return minimalOrientationValue(tiff) === orientation;
}

/**
 * Strip metadata from a JPEG without re-encoding.
 *
 * @param {Uint8Array} bytes
 * @param {import('./common.js').FormatStripOptions} options
 * @returns {import('./common.js').FormatStripResult}  `partial: true` when the file was salvaged
 * @throws {import('./errors.js').StripError} 'malformed' if the damage is before the image data
 */
export function stripJpeg(bytes, options) {
  const layout = walkJpeg(bytes);
  // Every part the walker returned is inside the file, so if it got as far as SOS the
  // whole header is known and safe to clean. Damage before SOS: nothing is safe to copy.
  const salvage = layout.malformed && layout.parts.some((p) => p.label === 'SOS');
  if (!salvage) requireWellFormed(layout);

  const out = new OutputBuilder();
  /** @type {import('./common.js').RemovedItem[]} */
  const removed = [];
  /** @type {import('./common.js').KeptItem[]} */
  const kept = [];
  const orientation = wantsOrientation(options)
    ? /** @type {number} */ (options.orientation)
    : null;
  let orientationDone = orientation === null;

  for (const part of layout.parts) {
    const decision = decide(bytes, part, options);
    const slice = bytes.subarray(part.offset, part.offset + part.length);

    if (!orientationDone) {
      if (isOwnOrientationApp1(bytes, part, /** @type {number} */ (orientation))) {
        out.push(slice); // already exactly what we would write: keeps stripping idempotent
        addKept(kept, 'orientation', KEEP_REASONS.orientation);
        orientationDone = true;
        continue;
      }
      // Goes right after SOI and a kept JFIF APP0, before everything else.
      const isJfif = part.marker === 0xe0 && decision.action !== 'drop';
      if (part.label !== 'SOI' && !isJfif) {
        out.push(buildOrientationApp1(/** @type {number} */ (orientation)));
        addKept(kept, 'orientation', KEEP_REASONS.orientation);
        orientationDone = true;
      }
    }

    if (decision.action === 'keep') {
      out.push(slice);
      if (decision.keptLabel)
        addKept(kept, decision.keptLabel, /** @type {string} */ (decision.reason));
    } else if (decision.action === 'rewrite') {
      out.push(decision.bytes);
      addRemoved(removed, decision.removedLabel, decision.removedBytes, decision.description);
      addKept(kept, decision.keptLabel, decision.reason);
    } else {
      addRemoved(removed, decision.label, part.length, decision.description);
    }
  }

  if (salvage) {
    const last = /** @type {import('../walk.js').Part} */ (layout.parts.at(-1));
    out.push(bytes.subarray(last.offset + last.length)); // the damaged rest, unchanged
    const endsWithEoi = bytes.length >= 4 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
    if (!endsWithEoi) out.push(EOI); // so viewers can show the partial picture
    return { bytes: out.toBytes(), removed, kept, warnings: [SALVAGE_WARNING], partial: true };
  }
  if (layout.trailer) addRemoved(removed, 'trailer', layout.trailer.length);
  return { bytes: out.toBytes(), removed, kept, warnings: [] };
}
