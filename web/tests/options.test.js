// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OPTIONS,
  OPTIONS_KEY,
  createOptionsPanel,
  createOptionsStore,
  sameOptions,
} from '../src/ui/options.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((k) => (data.has(k) ? data.get(k) : null)),
    setItem: vi.fn((k, v) => data.set(k, v)),
    data,
  };
}

afterEach(() => document.body.replaceChildren());

describe('options store', () => {
  it('defaults: keep rotation and colour profile', () => {
    expect(createOptionsStore({ storage: memoryStorage() }).get()).toEqual(DEFAULT_OPTIONS);
    expect(DEFAULT_OPTIONS).toEqual({ keepOrientation: true, keepColorProfile: true });
  });

  it('saves and loads from storage', () => {
    const storage = memoryStorage();
    createOptionsStore({ storage }).set({ keepColorProfile: false });
    expect(JSON.parse(storage.data.get(OPTIONS_KEY))).toEqual({
      keepOrientation: true,
      keepColorProfile: false,
    });
    expect(createOptionsStore({ storage }).get().keepColorProfile).toBe(false);
  });

  it('ignores junk in storage', () => {
    const storage = memoryStorage({ [OPTIONS_KEY]: '{"keepOrientation":"no","x":1' });
    expect(createOptionsStore({ storage }).get()).toEqual(DEFAULT_OPTIONS);
    const typed = memoryStorage({
      [OPTIONS_KEY]: '{"keepOrientation":"no","keepColorProfile":false}',
    });
    expect(createOptionsStore({ storage: typed }).get()).toEqual({
      keepOrientation: true,
      keepColorProfile: false,
    });
  });

  it('still works when storage throws (blocked / private mode)', () => {
    const storage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = createOptionsStore({ storage });
    expect(store.get()).toEqual(DEFAULT_OPTIONS);
    store.set({ keepOrientation: false });
    expect(store.get().keepOrientation).toBe(false);
    expect(createOptionsStore({ storage: null }).get()).toEqual(DEFAULT_OPTIONS);
  });

  it('tells subscribers about real changes only, and returns copies', () => {
    const store = createOptionsStore({ storage: memoryStorage() });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set({ keepOrientation: true }); // no change
    store.set({ keepOrientation: false });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ keepOrientation: false, keepColorProfile: true });
    store.get().keepOrientation = true;
    expect(store.get().keepOrientation).toBe(false);
    unsubscribe();
    store.set({ keepOrientation: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('sameOptions compares the two settings', () => {
    expect(sameOptions(DEFAULT_OPTIONS, { ...DEFAULT_OPTIONS })).toBe(true);
    expect(sameOptions(DEFAULT_OPTIONS, { ...DEFAULT_OPTIONS, keepColorProfile: false })).toBe(
      false,
    );
    expect(sameOptions(null, DEFAULT_OPTIONS)).toBe(false);
  });
});

describe('options panel', () => {
  it('a collapsed details with two labelled checkboxes and hints', () => {
    const store = createOptionsStore({ storage: memoryStorage() });
    const panel = createOptionsPanel({ store });
    document.body.append(panel);
    expect(panel.tagName).toBe('DETAILS');
    expect(panel.open).toBe(false);
    expect(panel.querySelector('summary').textContent).toMatch(/Cleaning options/);
    const boxes = [...panel.querySelectorAll('input[type=checkbox]')];
    expect(boxes.map((b) => b.checked)).toEqual([true, true]);
    for (const box of boxes) {
      expect(panel.querySelector(`label[for="${box.id}"]`)).not.toBeNull();
      const hint = document.getElementById(box.getAttribute('aria-describedby'));
      expect(hint.textContent.length).toBeGreaterThan(10);
    }
    expect(panel.textContent).toContain('Only the rotation value is kept, nothing else.');
  });

  it('changing a box updates the store, and store changes update the boxes', () => {
    const store = createOptionsStore({ storage: memoryStorage() });
    const panel = createOptionsPanel({ store });
    const [rotation, colour] = panel.querySelectorAll('input');
    colour.checked = false;
    colour.dispatchEvent(new Event('change'));
    expect(store.get().keepColorProfile).toBe(false);
    store.set({ keepOrientation: false });
    expect(rotation.checked).toBe(false);
  });
});
