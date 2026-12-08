import './styles/variables.css';
import './styles/base.css';
import './styles/components.css';
// Last, so its phone-size overrides win over the component styles.
import './styles/layout.css';
import rules from '../../shared/rules.json';
import { formatSize } from './core/format.js';
import { createBatchBar } from './ui/batchBar.js';
import { createDropzone } from './ui/dropzone.js';
import { createErrorCard, createFileCard } from './ui/fileCard.js';
import { createFileList } from './ui/fileList.js';
import { createOptionsPanel, createOptionsStore } from './ui/options.js';
import { createSummaryBar } from './ui/summaryBar.js';
import { createEngine } from './ui/workerClient.js';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const REPO_URL = 'https://github.com/abdallh633/metascrub';

const app = /** @type {HTMLElement} */ (document.querySelector('#app'));

/** Top bar: logo and a plain link to the source (a link, not a request). */
function renderTopBar() {
  const bar = document.createElement('header');
  bar.className = 'topbar';
  const logo = document.createElement('p');
  logo.className = 'logo';
  logo.textContent = '🛡️ MetaScrub';
  const link = document.createElement('a');
  link.href = REPO_URL;
  link.className = 'topbar-link';
  link.textContent = 'GitHub ↗';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  bar.append(logo, link);
  return bar;
}

function renderHero() {
  const hero = document.createElement('section');
  hero.className = 'hero';
  const title = document.createElement('h1');
  title.textContent = 'See what your photos secretly reveal.';
  const promise = document.createElement('p');
  promise.className = 'hero-promise';
  promise.textContent = '🔒 Everything happens on your device. No uploads.';
  hero.append(title, promise);
  return hero;
}

// Reading, cleaning and verifying run in a Web Worker (or on the page if it can't start).
const engine = createEngine();
const options = createOptionsStore();
const optionsPanel = createOptionsPanel({ store: options });
optionsPanel.hidden = true;

const batch = createBatchBar({ getCards: () => list.cards });
const summary = createSummaryBar({
  extra: batch.element,
  onClearAll: () => {
    batch.reset();
    list.clear();
    // The button that had focus is gone with the bar: go back to the drop zone.
    /** @type {HTMLElement|null} */ (document.querySelector('.dropzone'))?.focus();
  },
});
const list = createFileList({
  onChange: (cards) => {
    summary.update(cards);
    batch.update();
    optionsPanel.hidden = cards.length === 0;
  },
});
const onRemove = (/** @type {import('./ui/fileCard.js').Card} */ card) => list.remove(card);

options.subscribe((current) => {
  for (const card of list.cards) card.setCurrentOptions?.(current);
  batch.update();
});

/**
 * Read each file locally and show a card. Nothing is sent anywhere.
 * @param {File[]} files
 */
async function handleFiles(files) {
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      list.add(
        createErrorCard({
          name: file.name,
          message: `This file is ${formatSize(file.size)}. The limit is ${formatSize(MAX_FILE_BYTES)}, so it was skipped.`,
          onRemove,
        }),
      );
      continue;
    }
    try {
      // The buffer is handed to the worker (not copied); cleaning reads the file again.
      const { result, report } = await engine.analyze(await file.arrayBuffer());
      list.add(
        createFileCard({
          name: file.name,
          size: file.size,
          result,
          report,
          categories: rules.categories,
          file,
          onRemove,
          engine,
          getOptions: options.get,
          onStateChange: () => batch.update(),
        }),
      );
    } catch {
      list.add(
        createErrorCard({ name: file.name, message: 'This file could not be opened.', onRemove }),
      );
    }
  }
}

const hero = renderHero();
hero.append(createDropzone({ onFiles: handleFiles }));
app.append(hero, optionsPanel, summary.element, list.element);
app.before(renderTopBar());
