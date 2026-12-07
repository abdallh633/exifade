/**
 * Test helpers for loading the committed fixtures (see fixtures/README.md).
 */
import fs from 'node:fs';
import path from 'node:path';

// Plain paths rather than `new URL(..., import.meta.url)`: in the jsdom test environment
// the URL class is jsdom's, and Node's fs rejects it.
const FIXTURES = path.resolve(import.meta.dirname, '../../fixtures');

/** The answer key: { [fileName]: { type, valid, hasGps, gps, fields, ... } } */
export const expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));

/** All fixture file names, in answer-key order. */
export const fixtureNames = Object.keys(expected);

/**
 * Read a fixture as a plain Uint8Array (not a Node Buffer), like the browser gives us.
 * @param {string} name
 * @returns {Uint8Array}
 */
export function loadFixture(name) {
  const buf = fs.readFileSync(path.join(FIXTURES, 'images', name));
  return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}
