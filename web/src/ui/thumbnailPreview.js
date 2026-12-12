/**
 * Shows the small preview image hidden inside the file (EXIF thumbnail).
 * Cropping a photo often leaves this preview untouched, so it can reveal what was cut out.
 */

import { button, el, linkDisclosure, setButtonContent } from './dom.js';

export const THUMBNAIL_CAPTION =
  'This small copy is hidden inside your file. If you cropped the photo, it may still show the parts you cut out.';

/**
 * True when the bytes start with a JPEG signature (FF D8 FF).
 * @param {Uint8Array|null|undefined} data
 */
export function isJpeg(data) {
  return !!data && data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}

/**
 * A [View] button and the panel it opens. The image is only decoded on the first click.
 *
 * @param {object} input
 * @param {Document} input.doc
 * @param {Uint8Array|null} input.data  thumbnail bytes from the reader (null if too big)
 * @param {import('./dom.js').UrlTracker} input.urls
 * @returns {{ button: HTMLButtonElement, panel: HTMLElement }}
 */
export function createThumbnailPreview({ doc, data, urls }) {
  const trigger = button(doc, 'View', 'button button-ghost button-sm thumb-button', 'eye');
  trigger.setAttribute('aria-label', 'View the hidden thumbnail');
  const panel = el(doc, 'div', undefined, 'thumbnail-preview');
  let built = false;

  const build = () => {
    built = true;
    if (!data) {
      panel.append(el(doc, 'p', 'This thumbnail is too large to preview here.', 'hint'));
      return;
    }
    if (!isJpeg(data)) {
      panel.append(el(doc, 'p', 'Thumbnail in unknown format', 'hint'));
      return;
    }
    const figure = el(doc, 'figure');
    const img = /** @type {HTMLImageElement} */ (el(doc, 'img'));
    img.src = urls.create(new Blob([/** @type {BlobPart} */ (data)], { type: 'image/jpeg' }));
    img.alt = 'Hidden thumbnail found inside the file';
    img.decoding = 'async';
    figure.append(img, el(doc, 'figcaption', THUMBNAIL_CAPTION));
    panel.append(figure);
  };

  linkDisclosure(trigger, panel, false, (open) => {
    if (open && !built) build();
    setButtonContent(trigger, open ? 'Hide' : 'View', 'eye');
  });
  return { button: trigger, panel };
}
