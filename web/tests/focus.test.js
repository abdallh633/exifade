// @vitest-environment jsdom
// Keyboard focus moves into a panel when it opens (Step 07, small fixes from Step 05).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMapControl, resetMapConsent } from '../src/ui/map.js';
import { createMetadataTable } from '../src/ui/metadataTable.js';
import { analyse, fakeLeaflet, flush, rules } from './uiHelpers.js';

const GPS = { latitude: 48.8584, longitude: 2.2945 };

beforeEach(() => resetMapConsent());
afterEach(() => document.body.replaceChildren());

describe('focus moves into opened panels', () => {
  it('the fields table: to its search box (many fields) or the panel itself', async () => {
    for (const name of ['gps_full.jpg', 'with_comment.jpg']) {
      const { result, report } = await analyse(name);
      const t = createMetadataTable({ doc: document, report, categories: rules.categories });
      document.body.append(t.button, t.panel);
      expect(document.activeElement).not.toBe(t.panel); // nothing moves until opened
      t.button.click();
      const search = t.panel.querySelector('.field-search');
      expect(document.activeElement).toBe(search ?? t.panel);
      expect(result.fields.length).toBeGreaterThan(0);
    }
  });

  it('the map: notice button, then the loading status, then the map itself', async () => {
    const L = fakeLeaflet();
    const control = createMapControl({ doc: document, gps: GPS, load: async () => L });
    document.body.append(control.button, control.panel);
    control.button.click();
    expect(document.activeElement.textContent).toBe('Load map');
    document.activeElement.click();
    expect(document.activeElement.classList).toContain('map-status');
    await flush();
    expect(document.activeElement.classList).toContain('map-box');
  });
});
