// @vitest-environment jsdom
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanBuffer } from '../src/core/engine.js';
import { makeZip } from '../src/core/zip.js';
import { batchResultText, createBatchBar, zipNotes } from '../src/ui/batchBar.js';
import { createFileList } from '../src/ui/fileList.js';
import { createSummaryBar } from '../src/ui/summaryBar.js';
import { fixtureCard, installUrlSpies } from './uiHelpers.js';

const engine = { clean: vi.fn((buffer, options) => cleanBuffer(buffer, options)) };

let spies;
beforeEach(() => {
  spies = installUrlSpies();
  engine.clean.mockClear();
  HTMLAnchorElement.prototype.click = vi.fn();
});
afterEach(() => document.body.replaceChildren());

async function setup(names, extra = {}) {
  const list = createFileList();
  const zip = vi.fn((entries, options) => makeZip(entries, options));
  const bar = createBatchBar({ getCards: () => list.cards, zip, now: () => new Date(2026, 11, 8) });
  const summary = createSummaryBar({ onClearAll: () => list.clear(), extra: bar.element });
  document.body.append(summary.element);
  for (const name of names) {
    list.add(await fixtureCard(name, { engine, onStateChange: () => bar.update(), ...extra }));
  }
  bar.update();
  const $ = (sel) => bar.element.querySelector(sel);
  return { list, bar, zip, $, summary };
}

describe('batch bar', () => {
  it('Clean all cleans every image one by one, with progress, then offers the ZIP', async () => {
    const { list, bar, $ } = await setup([
      'gps_full.jpg',
      'text_chunks.png',
      'not_image.txt',
      'exif.webp',
    ]);
    expect(bar.element.closest('.summary-bar')).not.toBeNull();
    expect($('.zip-button').hidden).toBe(true);
    expect($('.batch-status').getAttribute('aria-live')).toBe('polite');

    const statuses = [];
    const observer = new MutationObserver(() => statuses.push($('.batch-status').textContent));
    observer.observe($('.batch-status'), { childList: true, characterData: true, subtree: true });

    $('.clean-all').click();
    expect(bar.running).toBe(true);
    expect($('.cancel-button').hidden).toBe(false);
    expect($('.batch-progress').hidden).toBe(false);
    await vi.waitFor(() => expect(bar.running).toBe(false));
    observer.disconnect();

    expect(statuses).toContain('Cleaning 1 of 3…');
    expect(statuses).toContain('Cleaning 3 of 3…');
    expect($('.batch-status').textContent).toBe('Cleaned 3 files.');
    expect(list.cards.filter((c) => c.state === 'done')).toHaveLength(3);
    expect($('.zip-button').hidden).toBe(false);
    expect($('.cancel-button').hidden).toBe(true);
    expect($('.clean-all').disabled).toBe(true); // nothing left to clean
    // Batch cleaning doesn't yank focus into each card.
    expect(document.activeElement?.classList.contains('clean-heading')).toBe(false);
  });

  it('skips already-clean cards and keeps going after a failure', async () => {
    const { list, $ } = await setup(['gps_full.jpg', 'bad_length.jpg', 'gps_only.jpg']);
    await list.cards[0].clean();
    engine.clean.mockClear();
    $('.clean-all').click();
    await vi.waitFor(() => expect($('.batch-status').textContent).toMatch(/^Cleaned/));
    expect(engine.clean).toHaveBeenCalledTimes(2);
    expect($('.batch-status').textContent).toBe(
      'Cleaned 1 file. 1 file could not be cleaned: bad_length.jpg. 1 file was already clean.',
    );
  });

  it('Cancel stops after the current file', async () => {
    const { list, $ } = await setup(['gps_full.jpg', 'gps_only.jpg', 'device_only.jpg']);
    $('.clean-all').click();
    $('.cancel-button').click();
    expect($('.batch-status').textContent).toBe('Stopping after the current file…');
    await vi.waitFor(() => expect($('.batch-status').textContent).toMatch(/Stopped/));
    expect(list.cards.filter((c) => c.state === 'done')).toHaveLength(1);
  });

  it('Download all (ZIP): only verified files, unique names, a note about the rest', async () => {
    const { list, zip, $ } = await setup([
      'gps_full.jpg',
      'gps_full.jpg',
      'bad_length.jpg',
      'gps_only.jpg',
    ]);
    await list.cards[0].clean();
    await list.cards[1].clean();
    await list.cards[2].clean(); // fails
    $('.zip-button').click();
    await vi.waitFor(() => expect($('.batch-status').textContent).toMatch(/^Downloaded/));
    expect($('.batch-status').textContent).toBe(
      'Downloaded metascrub_cleaned_2026-12-08.zip with 2 files. ' +
        '1 file was not added because it could not be verified clean. ' +
        '1 file was not added because it has not been cleaned yet.',
    );
    expect(zip.mock.calls[0][1]).toEqual({ type: 'blob' });
    const blob = spies.create.mock.calls.at(-1)[0];
    const opened = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(opened.files)).toEqual(['gps_full_clean.jpg', 'gps_full_clean (2).jpg']);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it('a limit error processes nothing', async () => {
    const { list, $ } = await setup(['gps_full.jpg', 'gps_only.jpg']);
    for (const card of list.cards) card.size = 300 * 1024 * 1024;
    $('.clean-all').click();
    await vi.waitFor(() => expect($('.batch-status').textContent).toMatch(/at most/));
    expect(engine.clean).not.toHaveBeenCalled();
  });

  it('reset() clears the status', async () => {
    const { bar, $ } = await setup(['gps_full.jpg', 'gps_only.jpg']);
    $('.clean-all').click();
    await vi.waitFor(() => expect(bar.running).toBe(false));
    bar.reset();
    expect($('.batch-status').textContent).toBe('');
  });
});

describe('texts', () => {
  it('batchResultText', () => {
    expect(
      batchResultText({ done: 0, failed: [], skipped: 0, cancelled: false, limitError: null }),
    ).toBe('Nothing was cleaned.');
    expect(
      batchResultText({
        done: 1,
        failed: [{ name: 'x', error: 'removed' }],
        skipped: 0,
        cancelled: true,
        limitError: null,
      }),
    ).toBe('Cleaned 1 file. Stopped before the end.');
  });

  it('zipNotes with nothing left out', () => {
    expect(zipNotes([])).toEqual([]);
  });
});
