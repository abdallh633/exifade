import './styles/main.css';
import rules from '../../shared/rules.json';
import { readMetadata } from './core/reader.js';
import { assessRisk } from './core/risk.js';
import { createDropzone } from './ui/dropzone.js';
import { formatSize, renderErrorCard, renderFileCard } from './ui/fileList.js';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

const app = /** @type {HTMLElement} */ (document.querySelector('#app'));

const header = document.createElement('header');
const title = document.createElement('h1');
title.textContent = 'MetaScrub';
const intro = document.createElement('p');
intro.textContent =
  'See the hidden data inside your photos: location, camera, dates, names and more.';
header.append(title, intro);

const results = document.createElement('div');
results.className = 'results';
results.setAttribute('aria-live', 'polite');

/**
 * Read each file locally and show a card. Nothing is sent anywhere.
 * @param {File[]} files
 */
async function handleFiles(files) {
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      results.append(
        renderErrorCard({
          name: file.name,
          message: `This file is ${formatSize(file.size)}. The limit is ${formatSize(MAX_FILE_BYTES)}, so it was skipped.`,
        }),
      );
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await readMetadata(bytes);
      const report = assessRisk(result, rules);
      results.append(
        renderFileCard({
          name: file.name,
          size: file.size,
          result,
          report,
          categories: rules.categories,
        }),
      );
    } catch {
      results.append(
        renderErrorCard({ name: file.name, message: 'This file could not be opened.' }),
      );
    }
  }
}

app.append(header, createDropzone({ onFiles: handleFiles }), results);
