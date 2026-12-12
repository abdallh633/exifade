// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAP_NOTICE,
  MAP_ZOOM,
  TILE_URL,
  coordinateText,
  createMapControl,
  resetMapConsent,
} from '../src/ui/map.js';
import { fakeLeaflet, flush } from './uiHelpers.js';

const EIFFEL = { latitude: 48.8584, longitude: 2.2945, altitude: 35 };

beforeEach(() => resetMapConsent());
afterEach(() => document.body.replaceChildren());

function setup(extra = {}) {
  const L = fakeLeaflet();
  const load = vi.fn(async () => L);
  const control = createMapControl({ doc: document, gps: EIFFEL, load, ...extra });
  document.body.append(control.button, control.panel);
  return { L, load, control };
}

describe('opt-in map', () => {
  it('does not load Leaflet until "Load map" is clicked', async () => {
    const { load, control } = setup();
    expect(load).not.toHaveBeenCalled();

    control.button.click();
    await flush();
    expect(load).not.toHaveBeenCalled(); // only the notice so far
    const notice = control.panel.querySelector('.map-notice');
    expect(notice.querySelector('p').textContent).toBe(MAP_NOTICE);
    expect(control.button.getAttribute('aria-expanded')).toBe('true');

    notice.querySelector('.button-primary').click();
    await flush();
    expect(load).toHaveBeenCalledOnce();
  });

  it('Cancel closes the notice without loading anything', async () => {
    const { load, control } = setup();
    control.button.click();
    const cancel = [...control.panel.querySelectorAll('.map-notice button')].find(
      (b) => b.textContent === 'Cancel',
    );
    cancel.click();
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(control.panel.hidden).toBe(true);
    expect(control.button.getAttribute('aria-expanded')).toBe('false');
    expect(control.panel.querySelector('.map-notice')).toBeNull();
  });

  it('builds the map at the photo position with OSM tiles, attribution and a div marker', async () => {
    const { L, control } = setup();
    control.button.click();
    control.panel.querySelector('.map-notice .button-primary').click();
    await flush();

    expect(L.instance.setView).toHaveBeenCalledWith([48.8584, 2.2945], MAP_ZOOM);
    const [url, options] = L.tileLayer.mock.calls[0];
    expect(url).toBe(TILE_URL);
    expect(options.maxZoom).toBe(19);
    expect(options.attribution).toContain('openstreetmap.org/copyright');
    expect(options.attribution).toContain('OpenStreetMap');
    expect(options.referrerPolicy).toBe('strict-origin-when-cross-origin');
    expect(L.divIcon).toHaveBeenCalledOnce();
    expect(L.divIcon.mock.calls[0][0].html).toMatch(/^<svg/);
    const [position, markerOptions] = L.marker.mock.calls[0];
    expect(position).toEqual([48.8584, 2.2945]);
    expect(markerOptions.icon).toBe(L.divIcon.mock.results[0].value);
  });

  it('shows decimal and DMS coordinates and copies them', async () => {
    const writeText = vi.fn(async () => {});
    const { control } = setup({ clipboard: { writeText } });
    control.button.click();
    control.panel.querySelector('.map-notice .button-primary').click();
    await flush();
    expect(control.panel.querySelector('.coords-decimal').textContent).toBe('48.8584, 2.2945');
    expect(control.panel.querySelector('.coords-dms').textContent).toBe(
      '48° 51′ 30.24″ N, 2° 17′ 40.2″ E',
    );
    const copy = [...control.panel.querySelectorAll('button')].find(
      (b) => b.textContent === 'Copy coordinates',
    );
    copy.click();
    await flush();
    expect(writeText).toHaveBeenCalledWith('48.8584, 2.2945');
    expect(control.panel.textContent).toContain('Copied');
  });

  it('copy falls back to a message without a clipboard', async () => {
    const { control } = setup({ clipboard: undefined });
    control.button.click();
    control.panel.querySelector('.map-notice .button-primary').click();
    await flush();
    [...control.panel.querySelectorAll('button')]
      .find((b) => b.textContent === 'Copy coordinates')
      .click();
    await flush();
    expect(control.panel.textContent).toContain('Copy failed');
  });

  it('remembers the choice for this page session (no second notice)', async () => {
    const first = setup();
    first.control.button.click();
    first.control.panel.querySelector('.map-notice .button-primary').click();
    await flush();

    const second = setup();
    second.control.button.click();
    await flush();
    expect(second.control.panel.querySelector('.map-notice')).toBeNull();
    expect(second.load).toHaveBeenCalledOnce();
  });

  it('destroy() removes the map', async () => {
    const { L, control } = setup();
    control.button.click();
    control.panel.querySelector('.map-notice .button-primary').click();
    await flush();
    control.destroy();
    expect(L.instance.remove).toHaveBeenCalledOnce();
  });

  it('a failed load shows a message instead of crashing', async () => {
    const control = createMapControl({
      doc: document,
      gps: EIFFEL,
      load: async () => {
        throw new Error('offline');
      },
    });
    document.body.append(control.button, control.panel);
    control.button.click();
    control.panel.querySelector('.map-notice .button-primary').click();
    await flush();
    expect(control.panel.textContent).toContain('The map could not be loaded.');
  });

  it('coordinateText handles the southern and western hemispheres', () => {
    expect(coordinateText(-33.8568, -151.2153)).toEqual({
      decimal: '-33.8568, -151.2153',
      dms: '33° 51′ 24.48″ S, 151° 12′ 55.08″ W',
    });
  });
});
