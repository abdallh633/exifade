import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { readMetadata } from '../src/core/reader.js';
import { assessRisk } from '../src/core/risk.js';
import { stripMetadata } from '../src/core/strip/index.js';
import { verifyClean } from '../src/core/verify.js';
import {
  CLEAN_FIXTURES,
  METADATA_FIXTURES,
  imageData,
  loadFixture,
  typeOf,
} from './stripHelpers.js';

describe.each(METADATA_FIXTURES)('%s (default options)', (name) => {
  it('strips losslessly to a verified-clean file', async () => {
    const original = loadFixture(name);
    const before = original.slice();
    const result = await stripMetadata(original);

    expect(result).toMatchObject({ ok: true, method: 'lossless', error: null, type: typeOf(name) });
    expect(original).toEqual(before); // input not modified
    expect(result.bytes).not.toBe(original);

    const verdict = await verifyClean(result.bytes, rules);
    expect(verdict.clean).toBe(true);
    expect(verdict.unexpectedContainers).toEqual([]);
    expect(assessRisk(await readMetadata(result.bytes), rules).score).toBe(0);

    // The compressed image is byte-for-byte the same.
    expect(imageData(result.bytes, result.type)).toEqual(imageData(original, result.type));

    // Smaller, and the removed bytes add up.
    expect(result.cleanedSize).toBe(result.bytes.length);
    expect(result.originalSize).toBe(original.length);
    expect(result.cleanedSize).toBeLessThan(result.originalSize);
    const removedBytes = result.removed.reduce((n, r) => n + r.bytes, 0);
    const added = result.kept.some((k) => k.label === 'orientation') ? 36 : 0;
    // WebP: dropping chunks doesn't change the 12-byte header; JPEG/PNG: exact.
    expect(result.originalSize - removedBytes + added).toBe(result.cleanedSize);
    for (const item of result.removed) {
      expect(item.bytes).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(3);
    }
  });

  it('is idempotent: stripping twice gives the same bytes', async () => {
    const once = await stripMetadata(loadFixture(name));
    const twice = await stripMetadata(once.bytes);
    expect(twice.bytes).toEqual(once.bytes);
    expect(twice.removed).toEqual([]);
  });
});

describe.each(CLEAN_FIXTURES)('%s', (name) => {
  it('comes out byte-identical with nothing removed', async () => {
    const original = loadFixture(name);
    const result = await stripMetadata(original);
    expect(result.ok).toBe(true);
    expect(result.removed).toEqual([]);
    expect(result.bytes).toEqual(original);
    expect(result.bytes).not.toBe(original); // a new array, not the input
  });
});
