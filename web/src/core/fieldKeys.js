/**
 * Canonical field names.
 *
 * exifr names most tags after the EXIF/IPTC/XMP standard, but not all. This map turns
 * exifr's names into the names MetaScrub uses everywhere (fixtures/expected.json, the
 * risk rules, the UI). It was built from what exifr 7.1.3 really returns for the
 * fixtures (see docs/build-log/reports/STEP_03_REPORT.md), not from guesses.
 *
 * Keys that are not in the map keep their exifr name.
 */

/** @type {Record<string, Record<string, string>>} */
export const KEY_MAP = {
  exif: {
    // EXIF tag 0xA431 is "BodySerialNumber" in the EXIF 2.3 spec; exifr calls it SerialNumber.
    SerialNumber: 'BodySerialNumber',
  },
  comment: {
    // We read JPEG COM segments ourselves (exifr doesn't); the canonical name is "Comment".
    COM: 'Comment',
  },
  iptc: {
    // IPTC-IIM dataset names use a hyphen ("By-line"); exifr drops it.
    Byline: 'By-line',
    BylineTitle: 'By-lineTitle',
  },
};

/**
 * Turn a source-specific raw key into the canonical key.
 *
 * XMP raw keys are "namespace:LocalName" (e.g. "dc:creator"); the canonical key is the
 * local name ("creator").
 *
 * @param {string} source  'ifd0' | 'exif' | 'gps' | 'ifd1' | 'iptc' | 'xmp' | 'comment' | ...
 * @param {string} rawKey
 * @returns {string}
 */
export function canonicalKey(source, rawKey) {
  const mapped = KEY_MAP[source]?.[rawKey];
  if (mapped) return mapped;
  if (source === 'xmp') {
    const colon = rawKey.indexOf(':');
    return colon === -1 ? rawKey : rawKey.slice(colon + 1);
  }
  return rawKey;
}
