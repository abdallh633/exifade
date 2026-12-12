/**
 * Drop zone: drag & drop, a file picker and paste (Ctrl+V).
 * Only collects File objects and hands them to `onFiles`. Files are never uploaded.
 * States (data-state on the button): idle, drag, busy; plus an error line under it.
 */

import { el } from './dom.js';
import { icon } from './icons.js';

/**
 * @param {object} options
 * @param {(files: File[]) => void} options.onFiles
 * @param {Document} [options.doc]  for tests
 * @returns {HTMLElement}
 */
export function createDropzone({ onFiles, doc = document }) {
  const section = doc.createElement('section');
  section.className = 'dropzone-section';
  section.setAttribute('aria-label', 'Add photos');

  const input = doc.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;
  input.id = 'file-input';

  // A real <button>: focusable, and Enter/Space open the picker without extra code.
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'dropzone';
  button.dataset.state = 'idle';
  button.setAttribute('aria-describedby', 'dropzone-help');
  const badge = el(doc, 'span', undefined, 'dropzone-icon');
  badge.append(icon(doc, 'image-up', 24));
  const title = el(doc, 'span', 'Drop photos here', 'dropzone-title');
  const subtitle = el(doc, 'span', 'or paste them, or ', 'dropzone-sub');
  // Looks like a button, but the whole drop zone is the real (single) button.
  subtitle.append(el(doc, 'span', 'choose files', 'dropzone-pick'));
  const formats = el(doc, 'span', 'JPEG · PNG · WebP · HEIC', 'dropzone-formats');
  const busy = el(doc, 'span', 'Reading photo…', 'dropzone-busy');
  busy.prepend(icon(doc, 'loader-circle'));
  button.append(badge, title, subtitle, formats, busy);

  const help = doc.createElement('p');
  help.id = 'dropzone-help';
  help.className = 'visually-hidden';
  help.textContent = 'Your photos are read on this device and never leave it.';

  // Errors that concern the drop itself (e.g. nothing usable was dropped).
  const error = el(doc, 'p', '', 'dropzone-error');
  error.setAttribute('role', 'status');

  section.append(button, input, help, error);

  const emit = (/** @type {FileList | File[] | null | undefined} */ list) => {
    const files = list ? Array.from(list) : [];
    if (files.length) onFiles(files);
  };

  button.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    emit(input.files);
    input.value = ''; // so choosing the same file again fires "change"
  });

  // Accept drops anywhere on the page, so a near-miss doesn't make the browser open
  // (or navigate to) the photo instead.
  let dragDepth = 0;
  const setActive = (/** @type {boolean} */ on) => {
    button.classList.toggle('is-dragging', on);
    if (button.dataset.state !== 'busy') button.dataset.state = on ? 'drag' : 'idle';
  };
  doc.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    dragDepth += 1;
    setActive(true);
  });
  doc.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setActive(false);
  });
  doc.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  doc.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    setActive(false);
    emit(event.dataTransfer?.files);
  });

  doc.addEventListener('paste', (event) => {
    const files = event.clipboardData?.files;
    if (files && files.length) {
      event.preventDefault();
      emit(files);
    }
  });

  return section;
}

/** @param {DragEvent} event */
function hasFiles(event) {
  const types = event.dataTransfer?.types;
  return !!types && Array.from(types).includes('Files');
}

/**
 * Show that photos are being read (or stop showing it), or an error under the drop zone.
 * @param {HTMLElement} section  the element createDropzone() returned
 * @param {'idle'|'busy'} state
 * @param {string} [errorText]  '' clears the error
 */
export function setDropzoneState(section, state, errorText) {
  const zone = /** @type {HTMLElement|null} */ (section.querySelector('.dropzone'));
  if (zone) {
    zone.dataset.state = state;
    zone.setAttribute('aria-busy', String(state === 'busy'));
  }
  const error = section.querySelector('.dropzone-error');
  if (error && errorText !== undefined) error.textContent = errorText;
}
