import './styles/variables.css';
import './styles/base.css';
import './styles/components.css';
import './styles/sections.css';
// Last, so its phone-size overrides win over the component styles.
import './styles/layout.css';
import './styles/print.css';
import rules from '../../shared/rules.json';
import { formatSize } from './core/format.js';
import { createBatchBar } from './ui/batchBar.js';
import { createDropzone } from './ui/dropzone.js';
import { createErrorCard, createFileCard } from './ui/fileCard.js';
import { createFileList } from './ui/fileList.js';
import { createOptionsPanel, createOptionsStore } from './ui/options.js';
import { createEmptyState, createSampleButton } from './ui/sample.js';
import { createSummaryBar } from './ui/summaryBar.js';
import { initThemeToggle } from './ui/theme.js';
import { createEngine } from './ui/workerClient.js';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

// The page shell (top bar, sections, footer) is static HTML in index.html.
const app = /** @type {HTMLElement} */ (document.querySelector('#app'));
initThemeToggle({
  button: /** @type {HTMLButtonElement} */ (document.querySelector('#theme-toggle')),
});
const version = document.querySelector('#app-version');
if (version) version.textContent = `v${__APP_VERSION__}`;

// Reading, cleaning and verifying run in a Web Worker (or on the page if it can't start).
const engine = createEngine();
const options = createOptionsStore();
const optionsPanel = createOptionsPanel({ store: options });
optionsPanel.hidden = true;
const emptyState = createEmptyState();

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
    emptyState.hidden = cards.length > 0;
  },
});
const onRemove = (/** @type {import('./ui/fileCard.js').Card} */ card) => list.remove(card);

options.subscribe((current) => {
  for (const card of list.cards) card.setCurrentOptions?.(current);
  batch.update();
});

/** Bring the first result into view (smoothly, unless the visitor asked for less motion). */
function scrollToResults(/** @type {HTMLElement} */ element) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

/**
 * Read each file locally and show a card. Nothing is sent anywhere.
 * @param {File[]} files
 */
async function handleFiles(files) {
  let scroll = list.cards.length === 0;
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      list.add(
        createErrorCard({
          name: file.name,
          message: `This file is ${formatSize(file.size)}. The limit is ${formatSize(MAX_FILE_BYTES)}, so it was skipped.`,
          onRemove,
        }),
      );
    } else {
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
    if (scroll) {
      scroll = false;
      const first = list.cards[0];
      if (first) scrollToResults(first.element);
    }
  }
}

app.append(
  createDropzone({ onFiles: handleFiles }),
  createSampleButton({ onFiles: handleFiles, baseUrl: import.meta.env.BASE_URL }),
  emptyState,
  optionsPanel,
  summary.live,
  summary.element,
  list.element,
);
