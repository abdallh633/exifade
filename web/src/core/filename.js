/**
 * Safe names for cleaned files. Pure functions, no DOM.
 *
 * The original name comes from the user's disk, but it is still untrusted text: it may
 * hold characters that are illegal on Windows, control characters, or a reserved device
 * name, and it ends up inside a ZIP that may be opened anywhere.
 */

export const MAX_FILE_NAME_LENGTH = 120;
export const FALLBACK_BASE = 'photo';
export const CLEAN_SUFFIX = '_clean';

/** Default extension for each output type. */
export const MIME_EXTENSIONS = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/tiff': 'tiff',
});

/** Extensions that already match an output type, so the user's spelling is kept. */
const MATCHING_EXTENSIONS = Object.freeze({
  'image/jpeg': ['jpg', 'jpeg', 'jpe', 'jfif'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
  'image/avif': ['avif'],
  'image/heic': ['heic', 'heif'],
  'image/tiff': ['tif', 'tiff'],
});

/** Device names Windows won't let you use as a file name (with any extension). */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

// eslint-disable-next-line no-control-regex
const ILLEGAL = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

/**
 * Remove characters that are illegal in file names and trim dots and spaces at the ends.
 * @param {string} text
 */
export function sanitizeFileName(text) {
  return String(text ?? '')
    .replace(ILLEGAL, '')
    .replace(/^[\s.]+|[\s.]+$/g, '');
}

/**
 * Cut a string to at most `max` UTF-16 units without splitting an emoji or other
 * surrogate pair.
 * @param {string} text
 * @param {number} max
 */
function cut(text, max) {
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out;
}

/**
 * The extension to use for a file of `mimeType`, keeping the original spelling
 * (`.jpeg`, `.JPG`) when it already matches the type.
 * @param {string} originalExt  without the dot, may be ''
 * @param {string} mimeType
 */
export function extensionFor(originalExt, mimeType) {
  const matching = MATCHING_EXTENSIONS[/** @type {keyof typeof MATCHING_EXTENSIONS} */ (mimeType)];
  if (matching?.includes(originalExt.toLowerCase())) return originalExt;
  return MIME_EXTENSIONS[/** @type {keyof typeof MIME_EXTENSIONS} */ (mimeType)] ?? 'jpg';
}

/**
 * The download name for a cleaned file: `holiday.jpg` → `holiday_clean.jpg`.
 * The extension follows the cleaned file's type (a re-encoded HEIC becomes `.jpg`).
 *
 * @param {string} originalName
 * @param {string} mimeType  type of the cleaned file, e.g. 'image/jpeg'
 * @returns {string}
 */
export function cleanFileName(originalName, mimeType) {
  // Split off the extension before trimming, so ".jpg" or "<>.jpg" has an empty base.
  const safe = String(originalName ?? '').replace(ILLEGAL, '');
  const dot = safe.lastIndexOf('.');
  const hasExt = dot !== -1 && dot < safe.length - 1;
  let base = sanitizeFileName(hasExt ? safe.slice(0, dot) : safe);
  const ext = sanitizeFileName(extensionFor(hasExt ? safe.slice(dot + 1).trim() : '', mimeType));
  if (!base) base = FALLBACK_BASE;

  const tail = `${CLEAN_SUFFIX}.${ext}`;
  base = cut(base, MAX_FILE_NAME_LENGTH - tail.length).replace(/[\s.]+$/, '') || FALLBACK_BASE;
  // Windows looks at the part before the first dot: "nul.tar_clean.jpg" is still NUL.
  const stem = `${base}${CLEAN_SUFFIX}`.split('.')[0];
  if (RESERVED.test(stem)) base = `_${base}`.slice(0, MAX_FILE_NAME_LENGTH - tail.length);
  return `${base}${tail}`;
}

/**
 * Make names unique: `photo_clean.jpg`, `photo_clean (2).jpg`, … Comparison ignores
 * case, because Windows and macOS file systems do.
 * @param {string[]} names
 * @returns {string[]}
 */
export function uniqueNames(names) {
  const used = new Set();
  return names.map((name) => {
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n += 1) candidate = `${base} (${n})${ext}`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}
