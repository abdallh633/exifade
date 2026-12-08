/**
 * Save a Blob as a file: object URL → temporary <a download> → click → remove.
 * The URL is revoked a moment later (revoking right away can cancel the download in
 * some browsers).
 */

export const REVOKE_DELAY_MS = 1500;

/**
 * @param {Blob} blob
 * @param {string} fileName  already sanitized (see core/filename.js)
 * @param {object} input
 * @param {import('./dom.js').UrlTracker} input.urls  so destroy() can revoke it too
 * @param {Document} [input.doc]
 * @param {number} [input.revokeDelayMs]
 * @param {(fn: () => void, ms: number) => unknown} [input.schedule]
 */
export function downloadBlob(
  blob,
  fileName,
  { urls, doc = document, revokeDelayMs = REVOKE_DELAY_MS, schedule = setTimeout },
) {
  const url = urls.create(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  schedule(() => urls.revoke(url), revokeDelayMs);
  return url;
}
