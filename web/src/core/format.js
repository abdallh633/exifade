/**
 * Turn raw metadata values into short, readable display strings.
 * Pure functions, no DOM.
 */

export const MAX_DISPLAY_LENGTH = 200;
const MAX_SMALL_BINARY = 8; // byte arrays up to this size are shown as numbers
const MAX_DEPTH = 3;

/**
 * Remove control characters (keeps tab/newline) so odd bytes can't mess up the page text.
 * @param {string} text
 */
function stripControlChars(text) {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const isControl = (code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f;
    if (!isControl) out += ch;
  }
  return out;
}

/**
 * Cut long text to MAX_DISPLAY_LENGTH characters and add "…".
 * @param {string} text
 */
export function truncate(text) {
  const chars = [...text];
  return chars.length > MAX_DISPLAY_LENGTH
    ? chars.slice(0, MAX_DISPLAY_LENGTH).join('') + '…'
    : text;
}

/**
 * Rewrite EXIF-style dates ("2024:05:01 14:32:10") and ISO dates ("2024-05-01T14:40:00")
 * as "2024-05-01 14:32:10". Pure text work: no Date object, so no time-zone shift.
 * @param {string} text
 */
export function formatDateText(text) {
  const exif = /^(\d{4}):(\d{2}):(\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?)(.*))?$/.exec(text);
  if (exif) {
    const [, y, m, d, time, rest] = exif;
    return time ? `${y}-${m}-${d} ${time}${rest ?? ''}` : `${y}-${m}-${d}`;
  }
  const iso = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)(.*)$/.exec(text);
  if (iso) return `${iso[1]} ${iso[2]}${iso[3]}`;
  return text;
}

/** @param {number} n */
export function formatNumber(n) {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(6)));
}

/**
 * GPS degrees/minutes/seconds array → 48° 51′ 30.24″
 * @param {unknown} value
 */
function formatDms(value) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) return null;
  const [d, m, s] = value;
  return `${formatNumber(d)}° ${formatNumber(m)}′ ${formatNumber(s)}″`;
}

/**
 * GPS time [12, 32, 10] → "12:32:10"
 * @param {unknown} value
 * @returns {string|null}
 */
export function formatGpsTime(value) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) return null;
  const pad = (/** @type {number} */ n) => {
    const text = formatNumber(n);
    return n < 10 ? `0${text}` : text;
  };
  return value.map(pad).join(':');
}

/**
 * An XMP editing event (xmpMM:History entry) as short text:
 * { action: 'saved', softwareAgent: 'FakeEditor 2.0', when: '2024-05-01T14:40:00' }
 * → "saved with FakeEditor 2.0 (2024-05-01)". Missing parts are left out.
 * Same rule in the CLI (cli/metascrub_cli/format.py); documented in shared/RULES.md.
 * @param {Record<string, unknown>} record
 * @param {number} depth
 * @returns {string|null} null when the object is not an editing event
 */
function formatEvent(record, depth) {
  if (!('action' in record) && !('softwareAgent' in record)) return null;
  const text = (/** @type {string} */ key) => formatInner(record[key], key, depth + 1);
  const action = text('action');
  const agent = text('softwareAgent');
  const date = text('when').split(' ')[0];
  const head = action && agent ? `${action} with ${agent}` : action || agent;
  if (head && date) return `${head} (${date})`;
  return head || date;
}

/**
 * @param {unknown} value
 * @param {string} key
 * @param {number} depth
 * @returns {string}
 */
function formatInner(value, key, depth) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return formatDateText(stripControlChars(value).trim());
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'invalid date' : value.toISOString();
  }
  if (value instanceof ArrayBuffer) return `<binary, ${value.byteLength} bytes>`;
  if (ArrayBuffer.isView(value)) {
    const view = /** @type {ArrayLike<number> & ArrayBufferView} */ (value);
    if (value instanceof DataView || view.length > MAX_SMALL_BINARY) {
      return `<binary, ${value.byteLength} bytes>`;
    }
    return Array.from(view).join(key === 'GPSVersionID' ? '.' : ', ');
  }
  if (depth >= MAX_DEPTH) return '…';
  if (Array.isArray(value)) {
    if (
      key === 'GPSLatitude' ||
      key === 'GPSLongitude' ||
      key === 'GPSDestLatitude' ||
      key === 'GPSDestLongitude'
    ) {
      const dms = formatDms(value);
      if (dms) return dms;
    }
    return value
      .slice(0, 50)
      .map((v) => formatInner(v, key, depth + 1))
      .join(', ');
  }
  if (typeof value === 'object') {
    const record = /** @type {Record<string, unknown>} */ (value);
    const event = formatEvent(record, depth);
    if (event !== null) return event;
    return Object.entries(record)
      .filter(([k]) => k !== 'parseType') // an RDF detail, not data
      .slice(0, 50)
      .map(([k, v]) => `${k}: ${formatInner(v, k, depth + 1)}`)
      .join('; ');
  }
  return String(value);
}

/**
 * Format any metadata value for display.
 *
 * @param {unknown} value
 * @param {string} [key]  canonical key, used for a few special cases (GPS, version IDs)
 * @returns {string}
 */
export function formatValue(value, key = '') {
  return truncate(formatInner(value, key, 0));
}

/**
 * Units for keys whose value is a bare number. The unit is fixed by the EXIF/XMP spec
 * for these keys, so it's safe to add. (GPSSpeed is left out: its unit depends on
 * GPSSpeedRef.)
 */
export const UNITS = Object.freeze({
  GPSAltitude: ' m',
  GPSHPositioningError: ' m',
  GPSImgDirection: '°',
  GPSDestBearing: '°',
  GPSTrack: '°',
  FocalLength: ' mm',
  FocalLengthIn35mmFormat: ' mm',
  FocalLengthIn35mmFilm: ' mm',
  ExposureTime: ' s',
  SubjectDistance: ' m',
});

const UNIT_LOOKUP = new Map(Object.entries(UNITS).map(([key, unit]) => [key.toLowerCase(), unit]));

const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

/**
 * Add the unit for a known key, e.g. ("GPSAltitude", "35") → "35 m".
 * Only bare numbers get a unit, so text that already has one is left alone.
 *
 * @param {string} key      canonical key (case-insensitive)
 * @param {string} display  the field's display text
 * @returns {string}
 */
export function withUnit(key, display) {
  const unit = UNIT_LOOKUP.get(String(key).toLowerCase());
  if (!unit || !PLAIN_NUMBER.test(display)) return display;
  return `${display}${unit}`;
}

/**
 * Decimal degrees → degrees/minutes/seconds with a hemisphere letter,
 * e.g. (48.8584, 'lat') → 48° 51′ 30.24″ N
 *
 * @param {number} value  decimal degrees
 * @param {'lat'|'lon'} axis
 * @returns {string}
 */
export function toDms(value, axis) {
  if (!Number.isFinite(value)) return '';
  const hemisphere = axis === 'lat' ? (value < 0 ? 'S' : 'N') : value < 0 ? 'W' : 'E';
  // Work in hundredths of a second so rounding can't produce 60″ or 60′.
  const total = Math.round(Math.abs(value) * 360000);
  const degrees = Math.floor(total / 360000);
  const minutes = Math.floor((total % 360000) / 6000);
  const seconds = (total % 6000) / 100;
  return `${degrees}° ${minutes}′ ${formatNumber(seconds)}″ ${hemisphere}`;
}

/**
 * File size as short text: 512 B, 10.6 KB, 50.0 MB.
 * @param {number} bytes
 * @returns {string}
 */
export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
