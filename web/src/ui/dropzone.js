/**
 * Drop zone: drag & drop, a file picker and paste (Ctrl+V).
 * Only collects File objects and hands them to `onFiles`. Files are never uploaded.
 */

/**
 * @param {object} options
 * @param {(files: File[]) => void} options.onFiles
 * @param {Document} [options.doc]  for tests
 * @returns {HTMLElement}
 */
export function createDropzone({ onFiles, doc = document }) {
  const section = doc.createElement('section');
  section.className = 'dropzone-section';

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
  button.setAttribute('aria-describedby', 'dropzone-help');
  const icon = doc.createElement('span');
  icon.className = 'dropzone-icon';
  icon.textContent = '📷';
  icon.setAttribute('aria-hidden', 'true');
  const title = doc.createElement('span');
  title.className = 'dropzone-title';
  title.append('Drop photos here, paste, or ');
  // Looks like a button, but the whole drop zone is the real (single) button.
  const pill = doc.createElement('span');
  pill.className = 'dropzone-pill';
  pill.textContent = 'Choose photos';
  title.append(pill);
  const subtitle = doc.createElement('span');
  subtitle.className = 'dropzone-formats';
  subtitle.textContent = 'JPEG · PNG · WebP · HEIC (read only)';
  button.append(icon, title, subtitle);

  const help = doc.createElement('p');
  help.id = 'dropzone-help';
  help.className = 'visually-hidden';
  help.textContent = 'Your photos are read on this device and never leave it.';

  section.append(button, input, help);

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
  const setActive = (/** @type {boolean} */ on) => button.classList.toggle('is-dragging', on);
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
