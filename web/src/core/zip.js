/**
 * Build a ZIP of cleaned files. JSZip is loaded only when needed, as its own chunk.
 */

import { uniqueNames } from './filename.js';

/**
 * Every entry gets this date, so the ZIP doesn't record when the photos were cleaned.
 * JSZip stores dates as UTC, so a UTC date reads back the same in every time zone.
 */
export const ZIP_ENTRY_DATE = new Date(Date.UTC(2000, 0, 1));

/** Load JSZip on demand. */
export async function loadJsZip() {
  const module = await import('jszip');
  return module.default ?? module;
}

/**
 * `metascrub_cleaned_YYYY-MM-DD.zip`, using the local date.
 * @param {Date} [date]
 */
export function zipFileName(date = new Date()) {
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `metascrub_cleaned_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}

/**
 * @typedef {object} ZipEntry
 * @property {string} name
 * @property {Uint8Array|Blob|ArrayBuffer} data
 */

/**
 * Make a ZIP (no compression: photos are already compressed) with unique names.
 *
 * @param {ZipEntry[]} entries
 * @param {object} [options]
 * @param {'uint8array'|'blob'} [options.type='uint8array']
 * @param {any} [options.JSZip]  injectable for tests
 * @returns {Promise<{ data: Uint8Array|Blob, names: string[] }>}
 */
export async function makeZip(entries, { type = 'uint8array', JSZip } = {}) {
  const Zip = JSZip ?? (await loadJsZip());
  const zip = new Zip();
  const names = uniqueNames(entries.map((e) => e.name));
  entries.forEach((entry, i) => {
    zip.file(names[i], entry.data, {
      binary: true,
      date: ZIP_ENTRY_DATE,
      createFolders: false,
    });
  });
  const data = await zip.generateAsync({
    type,
    compression: 'STORE',
    mimeType: 'application/zip',
  });
  return { data, names };
}
