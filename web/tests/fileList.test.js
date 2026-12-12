// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFileList } from '../src/ui/fileList.js';
import { createSummaryBar, summarize, summaryText } from '../src/ui/summaryBar.js';
import { resetMapConsent } from '../src/ui/map.js';
import { analyse, fakeLeaflet, fixtureCard, flush, installUrlSpies } from './uiHelpers.js';

let spies;
beforeEach(() => {
  spies = installUrlSpies();
  resetMapConsent();
});
afterEach(() => document.body.replaceChildren());

/** A list + summary bar wired together like main.js does. */
function page() {
  const summary = createSummaryBar({ onClearAll: () => list.clear() });
  const list = createFileList({ onChange: (cards) => summary.update(cards) });
  document.body.append(summary.element, list.element);
  return { list, summary };
}

describe('file list', () => {
  it('Remove revokes URLs, destroys the map and updates the list', async () => {
    const { list } = page();
    const L = fakeLeaflet();
    const card = await fixtureCard('gps_full.jpg', {
      loadLeaflet: async () => L,
      onRemove: (c) => list.remove(c),
    });
    list.add(card);
    card.element.querySelector('.map-button').click();
    card.element.querySelector('.map-notice .button-primary').click();
    await flush();

    card.element.querySelector('.remove-button').click();
    expect(list.cards).toHaveLength(0);
    expect(card.element.isConnected).toBe(false);
    expect(spies.revoke).toHaveBeenCalledWith('blob:test/1');
    expect(L.instance.remove).toHaveBeenCalledOnce();
  });

  it('Clear all removes every card, revokes all URLs and destroys all maps', async () => {
    const { list, summary } = page();
    const maps = [];
    for (const name of ['gps_full.jpg', 'gps_only.jpg', 'clean.jpg']) {
      const L = fakeLeaflet();
      maps.push(L);
      list.add(await fixtureCard(name, { loadLeaflet: async () => L }));
    }
    for (const card of list.cards.slice(0, 2)) {
      card.element.querySelector('.map-button').click();
      card.element
        .querySelector('.map-notice, .map-panel')
        ?.querySelector('.button-primary')
        ?.click();
      await flush();
    }
    expect(summary.element.hidden).toBe(false);

    summary.element.querySelector('.clear-all').click();
    expect(list.cards).toHaveLength(0);
    expect(list.element.children).toHaveLength(0);
    const created = spies.create.mock.results.map((r) => r.value).sort();
    expect(spies.revoke.mock.calls.map((c) => c[0]).sort()).toEqual(created);
    expect(maps[0].instance.remove).toHaveBeenCalledOnce();
    expect(maps[1].instance.remove).toHaveBeenCalledOnce();
    expect(summary.element.hidden).toBe(true);
  });
});

describe('summary bar', () => {
  it('counts 3 fixture results correctly', async () => {
    const entries = await Promise.all(
      ['gps_full.jpg', 'jpeg_trailer.jpg', 'clean.jpg'].map((n) => analyse(n)),
    );
    const s = summarize(entries);
    // gps_full: location, serial, thumbnail. jpeg_trailer: location + trailer. clean: nothing.
    expect(s).toEqual({ photos: 3, location: 2, serial: 1, hidden: 2, highest: 'critical' });
    expect(summaryText(s)).toBe(
      '3 photos · 2 reveal a location · 1 has a serial number · 2 have hidden data',
    );
  });

  it('leaves out zero parts and handles singulars', () => {
    expect(summaryText({ photos: 2, location: 1, serial: 0, hidden: 0 })).toBe(
      '2 photos · 1 reveals a location',
    );
    expect(summaryText({ photos: 2, location: 0, serial: 2, hidden: 1 })).toBe(
      '2 photos · 2 have serial numbers · 1 has hidden data',
    );
  });

  it('is shown only for 2+ files, with the highest level and a live region', async () => {
    const { list, summary } = page();
    const bar = summary.element;
    expect(bar.hidden).toBe(true);
    // The live region is outside the hidden bar and exists (empty) from the start, so the
    // first "2 photos" is announced.
    const live = summary.live;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.getAttribute('role')).toBe('status');
    expect(bar.contains(live)).toBe(false);
    expect(live.textContent).toBe('');

    list.add(await fixtureCard('clean.jpg'));
    expect(bar.hidden).toBe(true);
    list.add(await fixtureCard('with_xmp.jpg'));
    expect(bar.hidden).toBe(false);
    expect(bar.querySelector('.summary-text').textContent).toBe('2 photos');
    expect(live.textContent).toBe('2 photos');
    expect(bar.querySelector('.level-chip').textContent).toBe('High');

    list.add(await fixtureCard('not_image.txt'));
    expect(bar.querySelector('.summary-text').textContent).toBe('3 photos');
    expect(bar.querySelector('.level-chip').textContent).toBe('High');
  });
});
