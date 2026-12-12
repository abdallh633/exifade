// Shared helpers for the jsdom UI tests.
import { vi } from 'vitest';
import rules from '../../shared/rules.json';
import { buildAnatomy } from '../src/core/anatomy.js';
import { readMetadata } from '../src/core/reader.js';
import { assessRisk } from '../src/core/risk.js';
import { createFileCard } from '../src/ui/fileCard.js';
import { loadFixture } from './fixtures.js';

export { rules };

/** Read and assess a fixture. */
export async function analyse(name) {
  const bytes = loadFixture(name);
  const result = await readMetadata(bytes);
  const report = assessRisk(result, rules);
  const anatomy = buildAnatomy(bytes, { type: result.type, thumbnailBytes: result.thumbnailBytes });
  return { bytes, result, report, anatomy };
}

/**
 * jsdom has no URL.createObjectURL; install spies that hand out fake blob: URLs.
 * @returns {{ create: import('vitest').Mock, revoke: import('vitest').Mock }}
 */
export function installUrlSpies() {
  let n = 0;
  const create = vi.fn(() => `blob:test/${++n}`);
  const revoke = vi.fn();
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
  return { create, revoke };
}

/** A fake Leaflet namespace that records what the map code does. */
export function fakeLeaflet() {
  const map = {
    setView: vi.fn(() => map),
    remove: vi.fn(),
    invalidateSize: vi.fn(),
  };
  const layer = { addTo: vi.fn(() => layer) };
  const L = {
    map: vi.fn(() => map),
    tileLayer: vi.fn(() => layer),
    divIcon: vi.fn((options) => ({ options })),
    marker: vi.fn(() => layer),
    instance: map,
  };
  return L;
}

/**
 * Build a card for a fixture, with the original bytes as the "file".
 * @param {string} name
 * @param {object} [extra]  more createFileCard options
 */
export async function fixtureCard(name, extra = {}) {
  const { bytes, result, report, anatomy } = await analyse(name);
  const card = createFileCard({
    name,
    size: bytes.length,
    result,
    anatomy,
    report,
    categories: rules.categories,
    file: new Blob([bytes]),
    ...extra,
  });
  document.body.append(card.element);
  return card;
}

/** Let pending promises (dynamic imports, clipboard) settle. */
export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
