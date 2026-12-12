// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanBuffer } from '../src/core/engine.js';
import { DECODE_ERROR_MESSAGE } from '../src/core/strip/canvas.js';
import { REENCODE_WARNING } from '../src/core/strip/index.js';
import {
  DAMAGED_MESSAGE,
  GENERIC_FAILURE,
  LOSSLESS_TEXT,
  NOT_VERIFIED_TEXT,
  REENCODED_TEXT,
  SALVAGED_TEXT,
  VERIFIED_TEXT,
  displayLabel,
  failureMessage,
  sizeChangeText,
} from '../src/ui/cleanPanel.js';
import { createFileList } from '../src/ui/fileList.js';
import { fixtureCard, flush, installUrlSpies } from './uiHelpers.js';

let spies;
beforeEach(() => {
  spies = installUrlSpies();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** A fake engine that cleans for real on the main thread, with an optional override. */
function fakeEngine(override) {
  return {
    clean: vi.fn(async (buffer, options) => {
      const real = await cleanBuffer(buffer, options);
      return override ? override(real) : real;
    }),
    analyze: vi.fn(),
    terminate: vi.fn(),
  };
}

/** A promise we can resolve later, to look at the "cleaning" state. */
function deferred() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}

const $ = (root, sel) => root.querySelector(sel);
const texts = (root, sel) => [...root.querySelectorAll(sel)].map((n) => n.textContent);

describe('helpers', () => {
  it('sizeChangeText', () => {
    expect(sizeChangeText(10840, 8111)).toBe('10.6 KB → 7.9 KB (−2.7 KB, −25%)');
    expect(sizeChangeText(8111, 8111)).toBe('7.9 KB → 7.9 KB (no change)');
    expect(sizeChangeText(1000, 1500)).toBe('1000 B → 1.5 KB (+500 B, +50%)');
    expect(sizeChangeText(14_600_000, 14_597_200)).toBe('13.9 MB → 13.9 MB (−2.7 KB, <1%)');
  });

  it('failureMessage and displayLabel', () => {
    expect(failureMessage({ error: 'malformed' })).toBe(DAMAGED_MESSAGE);
    expect(failureMessage({ error: 'unsupported' })).toBe(DECODE_ERROR_MESSAGE);
    expect(failureMessage(null)).toBe(GENERIC_FAILURE);
    expect(displayLabel('WEBP:XMP ')).toBe('WEBP:XMP');
  });
});

describe('Clean on the card', () => {
  it('is the first action, and hidden for non-images or without an engine', async () => {
    const card = await fixtureCard('gps_full.jpg', { engine: fakeEngine() });
    expect($(card.element, '.card-actions').firstElementChild.classList).toContain('clean-button');
    expect(card.canClean).toBe(true);
    const text = await fixtureCard('not_image.txt', { engine: fakeEngine() });
    expect($(text.element, '.clean-button')).toBeNull();
    expect(text.canClean).toBe(false);
    const noEngine = await fixtureCard('gps_full.jpg');
    expect($(noEngine.element, '.clean-button')).toBeNull();
  });

  it('gps_full.jpg: spinner while cleaning, then the verified done panel', async () => {
    const gate = deferred();
    const engine = fakeEngine(async (real) => {
      await gate.promise;
      return real;
    });
    const states = [];
    const card = await fixtureCard('gps_full.jpg', {
      engine,
      onStateChange: (c) => states.push(c.state),
    });
    const button = $(card.element, '.clean-button');
    button.click();
    await flush();
    expect(card.state).toBe('cleaning');
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Cleaning…');
    expect($(button, '.icon-loader-circle')).not.toBeNull();
    expect(button.classList).toContain('is-loading');
    expect(card.element.getAttribute('aria-busy')).toBe('true');

    gate.resolve();
    await vi.waitFor(() => expect(card.state).toBe('done'));
    expect(states).toEqual(['cleaning', 'done']);
    expect(engine.clean).toHaveBeenCalledWith(expect.any(ArrayBuffer), {
      keepOrientation: true,
      keepColorProfile: true,
      orientation: null,
    });

    const el = card.element;
    expect(el.classList).toContain('cleaned');
    const panel = $(el, '.card-panels').firstElementChild;
    expect(panel.classList).toContain('clean-result');
    expect($(panel, '.verify-badge.verified').textContent).toBe(VERIFIED_TEXT);
    expect(texts(panel, '.removed-list .item-text')).toEqual([
      'EXIF metadata (camera, GPS, dates…)',
    ]);
    expect(texts(panel, '.removed-list .item-size')).toEqual(['2.7 KB']);
    expect($(panel, '.size-change').textContent).toBe('10.6 KB → 7.9 KB (−2.7 KB, −25%)');
    expect($(panel, '.method').textContent).toBe(LOSSLESS_TEXT);
    // Verified with score 0 reads "Clean" (the engine's level is still low).
    expect(texts(panel, '.before-after .level-chip')).toEqual(['Critical', 'Clean']);
    expect($(panel, '.before-after').textContent).toBe('Critical 100 → Clean 0');
    // Before/after anatomy: EXIF and its thumbnail are marked removed, image data is not.
    const [beforeBar, afterBar] = panel.querySelectorAll('.anatomy-compare .anatomy');
    const removed = [...beforeBar.querySelectorAll('.anatomy-seg.is-removed')].map(
      (s) => s.dataset.block,
    );
    expect(removed).toEqual(['exif', 'thumbnail']);
    expect(afterBar.querySelector('[data-block="exif"]')).toBeNull();
    expect(afterBar.querySelector('.anatomy-total').textContent).toBe('7.9 KB');
    expect($(panel, '.download-button')).not.toBeNull();
    expect($(panel, '.download-name').textContent).toBe('gps_full_clean.jpg');
    expect(texts(panel, '.kept-list li')).toEqual([
      'Basic JFIF header (version and pixel density, no personal data)',
    ]);
    // Focus moved to the result heading.
    expect(document.activeElement).toBe($(panel, '.clean-heading'));
    expect(button.textContent).toBe('Cleaned');

    expect(card.cleaned).toMatchObject({ fileName: 'gps_full_clean.jpg', verified: true });
    expect(card.cleaned.blob.type).toBe('image/jpeg');
    expect(card.cleaned.blob.size).toBe(8111);
  });

  it('jpeg_trailer.jpg lists the trailer in plain words', async () => {
    const card = await fixtureCard('jpeg_trailer.jpg', { engine: fakeEngine() });
    await card.clean();
    const removed = [...card.element.querySelectorAll('.removed-list li')].map((li) => [
      li.querySelector('.item-text').textContent,
      li.querySelector('.item-size').textContent,
    ]);
    expect(removed).toContainEqual(['Hidden data after the end of the image', '19 B']);
  });

  it('orientation_6.jpg passes the orientation and lists it as kept on purpose', async () => {
    const engine = fakeEngine();
    const card = await fixtureCard('orientation_6.jpg', { engine });
    await card.clean();
    expect(engine.clean.mock.calls[0][1].orientation).toBe(6);
    expect(texts(card.element, '.kept-list li')).toContain(
      'Keeps the photo upright (rotation value only)',
    );
  });

  it('the "not verified" path shows a warning and what is left', async () => {
    const engine = fakeEngine((real) => ({
      ...real,
      verify: {
        ...real.verify,
        clean: false,
        remainingFindings: [{ title: 'Exact location' }],
        unexpectedContainers: ['WEBP:XMP '],
      },
    }));
    const card = await fixtureCard('gps_full.jpg', { engine });
    await card.clean();
    const badge = $(card.element, '.verify-badge.not-verified');
    expect($(badge, '.verify-text').textContent).toBe(NOT_VERIFIED_TEXT);
    expect($(badge, '.icon-triangle-exclamation')).not.toBeNull();
    expect(texts(badge, 'li')).toEqual([
      'Exact location',
      'Metadata block still present: WEBP:XMP',
    ]);
    expect(card.cleaned.verified).toBe(false);
    expect(card.element.textContent).not.toContain('Verified clean');
  });

  it('re-encoded results say so and show the warning', async () => {
    const engine = fakeEngine((real) => ({
      ...real,
      strip: { ...real.strip, method: 'reencode', warnings: [REENCODE_WARNING] },
    }));
    const card = await fixtureCard('gps_full.jpg', { engine });
    await card.clean();
    expect($(card.element, '.method').textContent).toBe(REENCODED_TEXT);
    expect(texts(card.element, '.clean-result .message.warning')).toEqual([REENCODE_WARNING]);
  });

  it('truncated.jpg is salvaged: "file was damaged" label, warning, verified clean', async () => {
    const card = await fixtureCard('truncated.jpg', { engine: fakeEngine() });
    await card.clean();
    expect(card.state).toBe('done');
    expect($(card.element, '.method').textContent).toBe(SALVAGED_TEXT);
    expect($(card.element, '.method').classList).toContain('method-lossless-partial');
    expect(texts(card.element, '.clean-result .message.warning')[0]).toMatch(/already damaged/);
    expect($(card.element, '.verify-badge.verified')).not.toBeNull();
    expect(card.cleaned.fileName).toBe('truncated_clean.jpg');
  });

  it('the failed path: friendly message + Try again, which cleans again', async () => {
    const engine = fakeEngine();
    const card = await fixtureCard('bad_length.jpg', { engine });
    const outcome = await card.clean();
    expect(outcome).toEqual({ ok: false, error: DAMAGED_MESSAGE });
    expect(card.state).toBe('failed');
    const panel = $(card.element, '.clean-result.failed');
    expect($(panel, '.message.error').textContent).toBe(DAMAGED_MESSAGE);
    expect(document.activeElement).toBe($(panel, '.clean-heading'));
    expect($(card.element, '.clean-button').disabled).toBe(false);

    $(panel, '.retry-button').click();
    await vi.waitFor(() => expect(engine.clean).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(card.state).toBe('failed'));
    expect(card.element.querySelectorAll('.clean-result')).toHaveLength(1);
  });

  it('unsupported → the decode message; a thrown error → the generic message', async () => {
    const unsupported = fakeEngine((real) => ({
      strip: { ...real.strip, ok: false, bytes: null, error: 'unsupported' },
      verify: null,
    }));
    const a = await fixtureCard('gps_full.jpg', { engine: unsupported });
    await a.clean();
    expect($(a.element, '.clean-result .message.error').textContent).toBe(DECODE_ERROR_MESSAGE);

    const throwing = { clean: vi.fn(async () => Promise.reject(new Error('worker died'))) };
    const b = await fixtureCard('gps_full.jpg', { engine: throwing });
    expect(await b.clean()).toEqual({ ok: false, error: GENERIC_FAILURE });
  });

  it('Download saves the blob with the clean name; destroy() revokes the URL', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const clicks = [];
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click() {
      clicks.push({ href: this.href, download: this.download, attached: this.isConnected });
    };
    try {
      const card = await fixtureCard('gps_full.jpg', { engine: fakeEngine() });
      await card.clean();
      const before = spies.create.mock.calls.length;
      $(card.element, '.download-button').click();
      expect(spies.create.mock.calls.length).toBe(before + 1);
      expect(spies.create.mock.calls.at(-1)[0]).toBe(card.cleaned.blob);
      const url = spies.create.mock.results.at(-1).value;
      expect(clicks).toEqual([{ href: url, download: 'gps_full_clean.jpg', attached: true }]);
      expect(document.querySelector('a[download]')).toBeNull(); // removed again

      card.destroy();
      expect(spies.revoke).toHaveBeenCalledWith(url);
      expect(card.cleaned).toBeNull();
    } finally {
      HTMLAnchorElement.prototype.click = realClick;
    }
  });

  it('the download URL is also revoked after a short delay', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    HTMLAnchorElement.prototype.click = () => {};
    const card = await fixtureCard('gps_full.jpg', { engine: fakeEngine() });
    await card.clean();
    card.download();
    const url = spies.create.mock.results.at(-1).value;
    expect(spies.revoke).not.toHaveBeenCalledWith(url);
    vi.advanceTimersByTime(2000);
    expect(spies.revoke).toHaveBeenCalledWith(url);
  });

  it('changed options mark a cleaned card, with Clean again', async () => {
    let options = { keepOrientation: true, keepColorProfile: true };
    const engine = fakeEngine();
    const card = await fixtureCard('with_icc.jpg', { engine, getOptions: () => options });
    await card.clean();
    expect(card.isStale).toBe(false);

    options = { keepOrientation: true, keepColorProfile: false };
    card.setCurrentOptions(options);
    expect(card.isStale).toBe(true);
    const notice = $(card.element, '.stale-notice');
    expect(notice.textContent).toBe('Options changed: Clean again');

    card.setCurrentOptions({ keepOrientation: true, keepColorProfile: true });
    expect($(card.element, '.stale-notice')).toBeNull();

    card.setCurrentOptions(options);
    $(card.element, '.stale-notice button').click();
    await vi.waitFor(() => expect(engine.clean).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(card.state).toBe('done'));
    expect(engine.clean.mock.calls[1][1].keepColorProfile).toBe(false);
    expect(card.isStale).toBe(false);
    expect(texts(card.element, '.removed-list li').join()).toMatch(/colour profile/i);
  });

  it('removing a card while it cleans does not show a result', async () => {
    const gate = deferred();
    const card = await fixtureCard('gps_full.jpg', {
      engine: fakeEngine(async (real) => {
        await gate.promise;
        return real;
      }),
    });
    const list = createFileList();
    list.add(card);
    const pending = card.clean();
    list.remove(card);
    gate.resolve();
    expect(await pending).toEqual({ ok: false, error: 'removed' });
    expect(card.cleaned).toBeNull();
  });
});
