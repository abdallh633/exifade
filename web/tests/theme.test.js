// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { button, setButtonContent, withIcon } from '../src/ui/dom.js';
import { EMPTY_TEXT, createEmptyState, createSampleButton, SAMPLE_NAME } from '../src/ui/sample.js';
import {
  initThemeToggle,
  nextMode,
  normalizeMode,
  resolveTheme,
  THEME_COLORS,
  THEME_KEY,
  themeLabel,
} from '../src/ui/theme.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

function fakeMedia(matches) {
  const listeners = [];
  return {
    matches,
    addEventListener: (_type, fn) => listeners.push(fn),
    fire(next) {
      this.matches = next;
      for (const fn of listeners) fn();
    },
  };
}

describe('theme helpers', () => {
  it('cycles Auto → Light → Dark → Auto', () => {
    expect(nextMode('auto')).toBe('light');
    expect(nextMode('light')).toBe('dark');
    expect(nextMode('dark')).toBe('auto');
  });

  it('ignores unknown stored values', () => {
    expect(normalizeMode('dark')).toBe('dark');
    expect(normalizeMode('purple')).toBe('auto');
    expect(normalizeMode(null)).toBe('auto');
  });

  it('resolves Auto from the system setting', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('labels the current mode and the next one', () => {
    expect(themeLabel('auto')).toBe('Colour theme: Auto (follows your device). Switch to Light.');
    expect(themeLabel('dark')).toBe('Colour theme: Dark. Switch to Auto.');
  });
});

describe('initThemeToggle', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme-mode');
    document.head.replaceChildren();
    for (const media of ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)']) {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.setAttribute('media', media);
      document.head.append(meta);
    }
  });

  const metas = () =>
    [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content);

  it('starts from the saved mode and saves each click', () => {
    const storage = memoryStorage({ [THEME_KEY]: 'dark' });
    const toggle = button(document, '');
    initThemeToggle({ button: toggle, storage, media: fakeMedia(false) });
    const root = document.documentElement;
    expect(root.dataset.theme).toBe('dark');
    expect(root.dataset.themeMode).toBe('dark');
    expect(toggle.getAttribute('aria-label')).toContain('Dark');
    expect(metas()).toEqual([THEME_COLORS.dark, THEME_COLORS.dark]);

    toggle.click(); // → auto, system is light
    expect(root.dataset.theme).toBe('light');
    expect(storage.data.get(THEME_KEY)).toBe('auto');
    expect(metas()).toEqual([THEME_COLORS.light, THEME_COLORS.dark]);

    toggle.click(); // → light
    expect(root.dataset.themeMode).toBe('light');
    expect(storage.data.get(THEME_KEY)).toBe('light');
  });

  it('follows the system while in Auto only', () => {
    const media = fakeMedia(false);
    const toggle = button(document, '');
    initThemeToggle({ button: toggle, storage: memoryStorage(), media });
    expect(document.documentElement.dataset.theme).toBe('light');
    media.fire(true);
    expect(document.documentElement.dataset.theme).toBe('dark');

    toggle.click(); // light: system changes are ignored now
    media.fire(false);
    media.fire(true);
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('still works when storage throws', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const toggle = button(document, '');
    initThemeToggle({ button: toggle, storage, media: null });
    toggle.click();
    expect(document.documentElement.dataset.themeMode).toBe('light');
  });

  it('theme-init.js applies the same saved mode before the page script runs', () => {
    const source = readFileSync('public/theme-init.js', 'utf8');
    expect(source).toContain(`'${THEME_KEY}'`);
    window.localStorage.setItem(THEME_KEY, 'dark');
    // Same as the <script src> tag in index.html: run the file once in this page.
    new Function(source)();
    expect(document.documentElement.dataset.theme).toBe('dark');
    window.localStorage.setItem(THEME_KEY, 'nonsense');
    new Function(source)();
    expect(document.documentElement.dataset.themeMode).toBe('auto');
    window.localStorage.clear();
  });
});

describe('icon text', () => {
  it('icons are inline SVG hidden from screen readers; the text stays the name', () => {
    const node = button(document, 'Clean all', 'button', 'eraser');
    expect(node.textContent).toBe('Clean all');
    const svg = node.querySelector('svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.classList.contains('icon-eraser')).toBe(true);

    const status = withIcon(document, 'p', 'triangle-exclamation', 'Re-encoded');
    expect(status.textContent).toBe('Re-encoded');
    expect(status.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    setButtonContent(node, 'Plain text');
    expect(node.querySelector('svg')).toBeNull();
    expect(node.textContent).toBe('Plain text');
  });
});

describe('sample button', () => {
  it('loads sample.jpg from the site and passes it on as a file', async () => {
    const onFiles = vi.fn();
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff])));
    const row = createSampleButton({ onFiles, baseUrl: '/base/', fetchImpl });
    row.querySelector('button').click();
    await vi.waitFor(() => expect(onFiles).toHaveBeenCalled());
    expect(fetchImpl).toHaveBeenCalledWith(`/base/${SAMPLE_NAME}`);
    const [[files]] = onFiles.mock.calls;
    expect(files[0].name).toBe('sample.jpg');
    expect(files[0].size).toBe(3);
  });

  it('says so when the sample cannot be loaded', async () => {
    const onFiles = vi.fn();
    const fetchImpl = vi.fn(async () => new Response('', { status: 404 }));
    const row = createSampleButton({ onFiles, fetchImpl });
    row.querySelector('button').click();
    await vi.waitFor(() =>
      expect(row.querySelector('.sample-error').textContent).toBe(
        'The sample could not be loaded.',
      ),
    );
    expect(onFiles).not.toHaveBeenCalled();
    expect(row.querySelector('button').disabled).toBe(false);
  });

  it('the empty state says nothing is uploaded', () => {
    const note = createEmptyState(document);
    expect(note.textContent).toBe(EMPTY_TEXT);
    expect(note.querySelector('svg')).not.toBeNull();
  });
});
