/**
 * Verify a cleaned file by reading it again with the normal reader and risk engine.
 * "Always verify" is a golden rule: the UI only says "clean" when this agrees.
 */

import { readMetadata } from './reader.js';
import { assessRisk } from './risk.js';
import { KEEP_REASONS } from './strip/common.js';

/** Containers that may stay in a cleaned file, and why. */
export const ALLOWED_CONTAINERS = new Map([
  ['APP0', KEEP_REASONS.jfif],
  ['APP2:icc', KEEP_REASONS.icc],
  ['APP14', KEEP_REASONS.adobe],
  ['PNG:iCCP', KEEP_REASONS.icc],
  ['PNG:sRGB', KEEP_REASONS.pngColour],
  ['PNG:gAMA', KEEP_REASONS.pngColour],
  ['PNG:cHRM', KEEP_REASONS.pngColour],
  ['PNG:pHYs', KEEP_REASONS.pngColour],
  ['PNG:sBIT', KEEP_REASONS.pngColour],
  ['PNG:bKGD', KEEP_REASONS.pngColour],
  ['PNG:tRNS', KEEP_REASONS.pngColour],
  ['PNG:acTL', KEEP_REASONS.pngAnimation],
  ['PNG:fcTL', KEEP_REASONS.pngAnimation],
  ['PNG:fdAT', KEEP_REASONS.pngAnimation],
  ['WEBP:ICCP', KEEP_REASONS.icc],
]);

/** EXIF containers, allowed only when they hold nothing but the Orientation tag. */
const EXIF_CONTAINERS = new Set(['APP1:exif', 'PNG:eXIf', 'WEBP:EXIF']);
/** Field sources that come from an EXIF/TIFF block. */
const TIFF_SOURCES = new Set(['ifd0', 'exif', 'gps', 'ifd1', 'interop']);

/**
 * @typedef {object} VerifyResult
 * @property {boolean} clean  true only if nothing personal is left
 * @property {boolean} readable  false if the cleaned file couldn't be read back
 * @property {import('./risk.js').Finding[]} remainingFindings
 * @property {string[]} unexpectedContainers  containers that shouldn't be there
 * @property {Array<{label: string, reason: string}>} keptOnPurpose
 * @property {{offset: number, length: number} | null} trailer
 * @property {number} score  risk score of the cleaned file
 * @property {string|null} level  risk level of the cleaned file
 */

/**
 * @param {Uint8Array} cleanedBytes
 * @param {any} rules  the parsed shared/rules.json
 * @returns {Promise<VerifyResult>}
 */
export async function verifyClean(cleanedBytes, rules) {
  const result = await readMetadata(cleanedBytes);
  const report = assessRisk(result, rules);

  const tiffFields = result.fields.filter((f) => TIFF_SOURCES.has(f.source));
  const exifBlocks = result.containers.filter((c) => EXIF_CONTAINERS.has(c));
  const orientationOnly =
    exifBlocks.length === 1 && tiffFields.length === 1 && tiffFields[0].key === 'Orientation';

  /** @type {string[]} */
  const unexpectedContainers = [];
  /** @type {Array<{label: string, reason: string}>} */
  const keptOnPurpose = [];
  const keep = (/** @type {string} */ label, /** @type {string} */ reason) => {
    if (!keptOnPurpose.some((k) => k.label === label)) keptOnPurpose.push({ label, reason });
  };

  for (const label of result.containers) {
    if (ALLOWED_CONTAINERS.has(label))
      keep(label, /** @type {string} */ (ALLOWED_CONTAINERS.get(label)));
    else if (EXIF_CONTAINERS.has(label) && orientationOnly)
      keep('orientation', KEEP_REASONS.orientation);
    else if (!unexpectedContainers.includes(label)) unexpectedContainers.push(label);
  }
  // Fields from a block the scanner can't see (shouldn't happen) still count as left over.
  if (tiffFields.length && !exifBlocks.length) unexpectedContainers.push('EXIF');

  const readable = result.ok;
  const clean =
    readable &&
    !result.malformed &&
    report.findings.length === 0 &&
    !result.trailer &&
    unexpectedContainers.length === 0;

  return {
    clean,
    readable,
    remainingFindings: report.findings,
    unexpectedContainers,
    keptOnPurpose,
    trailer: result.trailer,
    score: report.score,
    level: report.level,
  };
}
