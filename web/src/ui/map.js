/**
 * Opt-in map of where the photo was taken.
 *
 * Privacy: nothing is loaded until the user agrees. Leaflet itself is a separate chunk
 * (dynamic import), and the only external requests are OpenStreetMap tiles, which
 * reveal the area being viewed (never the photo). The consent lasts for this page
 * session only.
 */

import { formatNumber, toDms } from '../core/format.js';
import { button, el, setButtonContent } from './dom.js';
import { icon } from './icons.js';

export const MAP_NOTICE =
  'The map is loaded from OpenStreetMap. Your photo is never sent, but the map server will see which area is being viewed.';
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const MAP_ZOOM = 16;

let consentGiven = false;

/** Forget the "Load map" choice (for tests). */
export function resetMapConsent() {
  consentGiven = false;
}

/**
 * Load Leaflet and its CSS only when needed, so they stay out of the main bundle.
 * @returns {Promise<any>}
 */
export async function loadLeaflet() {
  const [mod] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
  return mod.default ?? mod;
}

/**
 * A plain SVG pin in the accent colour (currentColor, set by .map-pin in CSS): Leaflet's
 * default PNG marker breaks with bundlers and costs requests. A fixed string of our own,
 * which Leaflet puts in the page; no file data goes into it.
 */
const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="42" viewBox="0 0 30 42" aria-hidden="true">' +
  '<path d="M15 1C7.3 1 1 7.2 1 14.9 1 25.3 15 41 15 41s14-15.7 14-26.1C29 7.2 22.7 1 15 1z" fill="currentColor" stroke="#fff" stroke-width="2"/>' +
  '<circle cx="15" cy="15" r="5.5" fill="#fff"/></svg>';

/**
 * @param {number} latitude
 * @param {number} longitude
 */
export function coordinateText(latitude, longitude) {
  return {
    decimal: `${formatNumber(Number(latitude.toFixed(6)))}, ${formatNumber(Number(longitude.toFixed(6)))}`,
    dms: `${toDms(latitude, 'lat')}, ${toDms(longitude, 'lon')}`,
  };
}

/**
 * @param {object} input
 * @param {Document} input.doc
 * @param {import('../core/reader.js').GpsPosition} input.gps
 * @param {() => Promise<any>} [input.load]  returns the Leaflet namespace (injectable for tests)
 * @param {Pick<Clipboard, 'writeText'>|undefined} [input.clipboard]
 * @returns {{ button: HTMLButtonElement, panel: HTMLElement, destroy: () => void }}
 */
export function createMapControl({
  doc,
  gps,
  load = loadLeaflet,
  clipboard = globalThis.navigator?.clipboard,
}) {
  const trigger = button(doc, 'Show on map', 'button button-secondary map-button', 'map');
  trigger.setAttribute('aria-expanded', 'false');
  const panel = el(doc, 'div', undefined, 'map-panel');
  panel.hidden = true;

  /** @type {any} */
  let map = null;
  /** @type {HTMLElement|null} */
  let notice = null;
  let loading = false;
  let destroyed = false;

  const setOpen = (/** @type {boolean} */ open) => {
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    setButtonContent(trigger, open ? 'Hide map' : 'Show on map', 'map');
    if (open) map?.invalidateSize?.();
  };

  const showNotice = () => {
    if (notice) return notice.querySelector('button')?.focus();
    notice = el(doc, 'div', undefined, 'map-notice');
    notice.setAttribute('role', 'group');
    notice.setAttribute('aria-label', 'Load the map?');
    const loadButton = button(doc, 'Load map', 'button button-primary button-sm');
    const cancel = button(doc, 'Cancel', 'button button-ghost button-sm');
    const buttons = el(doc, 'div', undefined, 'notice-actions');
    buttons.append(loadButton, cancel);
    const text = el(doc, 'div', undefined, 'notice-text');
    text.append(icon(doc, 'info'), el(doc, 'p', MAP_NOTICE));
    notice.append(text, buttons);
    loadButton.addEventListener('click', () => {
      consentGiven = true;
      notice?.remove();
      notice = null;
      void showMap();
      // The focused button just went away: keep focus inside the panel.
      status.focus();
    });
    cancel.addEventListener('click', () => {
      notice?.remove();
      notice = null;
      setOpen(false);
      trigger.focus();
    });
    panel.prepend(notice);
    loadButton.focus();
  };

  const status = el(doc, 'p', '', 'map-status hint');
  status.setAttribute('aria-live', 'polite');
  status.tabIndex = -1;

  const showMap = async () => {
    if (map || loading) return;
    loading = true;
    status.textContent = 'Loading map…';
    if (!status.isConnected) panel.append(status);
    try {
      const L = await load();
      if (destroyed) return;
      const box = el(doc, 'div', undefined, 'map-box');
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'Map of the photo location');
      panel.prepend(box);
      map = L.map(box, { scrollWheelZoom: false }).setView([gps.latitude, gps.longitude], MAP_ZOOM);
      L.tileLayer(TILE_URL, {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        // OSM needs a Referer from browser apps; this sends only our origin, no path.
        referrerPolicy: 'strict-origin-when-cross-origin',
      }).addTo(map);
      const icon = L.divIcon({
        className: 'map-pin',
        html: PIN_SVG,
        iconSize: [30, 42],
        iconAnchor: [15, 41],
      });
      L.marker([gps.latitude, gps.longitude], {
        icon,
        keyboard: false,
        title: 'Photo location',
      }).addTo(map);
      status.textContent = '';
      panel.append(coordinatesBlock());
      // Leaflet makes the map box focusable (arrow keys pan the map); make sure of it.
      if (box.tabIndex < 0) box.tabIndex = 0;
      if (doc.activeElement === status) box.focus();
    } catch {
      status.textContent = 'The map could not be loaded.';
    } finally {
      loading = false;
    }
  };

  const coordinatesBlock = () => {
    const { decimal, dms } = coordinateText(gps.latitude, gps.longitude);
    const block = el(doc, 'div', undefined, 'map-coords');
    const text = el(doc, 'p');
    text.append(el(doc, 'span', decimal, 'coords-decimal'), el(doc, 'span', dms, 'coords-dms'));
    const copy = button(doc, 'Copy coordinates', 'button button-secondary button-sm', 'copy');
    const copyStatus = el(doc, 'span', '', 'hint');
    copyStatus.setAttribute('aria-live', 'polite');
    copy.addEventListener('click', async () => {
      try {
        if (!clipboard?.writeText) throw new Error('no clipboard');
        await clipboard.writeText(decimal);
        copyStatus.textContent = 'Copied';
      } catch {
        copyStatus.textContent = 'Copy failed. Select the coordinates above and copy them.';
      }
    });
    block.append(text, copy, copyStatus);
    return block;
  };

  trigger.addEventListener('click', () => {
    const open = trigger.getAttribute('aria-expanded') !== 'true';
    setOpen(open);
    if (!open) return;
    if (map) return /** @type {HTMLElement|null} */ (panel.querySelector('.map-box'))?.focus();
    if (consentGiven) {
      void showMap();
      status.focus();
    } else showNotice();
  });

  return {
    button: trigger,
    panel,
    destroy() {
      destroyed = true;
      map?.remove();
      map = null;
    },
  };
}
