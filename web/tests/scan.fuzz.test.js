import { describe, expect, it } from 'vitest';
import { detectType } from '../src/core/filetype.js';
import { scanContainers } from '../src/core/scan.js';
import { readMetadata } from '../src/core/reader.js';
import { loadFixture } from './fixtures.js';

const ROUNDS = 500;
const MAX_MS_PER_ROUND = 200;
const SOURCES = ['gps_full.jpg', 'text_chunks.png', 'exif.webp'].map((name) => ({
  name,
  bytes: loadFixture(name),
}));

/** Small seeded PRNG (mulberry32) so a failing round can be reproduced. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Flip some bytes and sometimes cut the file short. */
function mutate(source, random) {
  let bytes = source.slice();
  const flips = 1 + Math.floor(random() * 20);
  for (let i = 0; i < flips; i++) {
    // Bias half the flips towards the header area, where the structure lives.
    const span = random() < 0.5 ? Math.min(bytes.length, 2048) : bytes.length;
    bytes[Math.floor(random() * span)] = Math.floor(random() * 256);
  }
  if (random() < 0.3) bytes = bytes.slice(0, Math.floor(random() * bytes.length));
  return bytes;
}

describe('fuzz: mutated fixtures', () => {
  it(`survives ${ROUNDS} rounds without throwing, each under ${MAX_MS_PER_ROUND} ms`, async () => {
    const random = prng(1337);
    let slowest = 0;
    for (let round = 0; round < ROUNDS; round++) {
      const source = SOURCES[round % SOURCES.length];
      const bytes = mutate(source.bytes, random);
      const start = performance.now();
      try {
        scanContainers(bytes, detectType(bytes));
        const result = await readMetadata(bytes);
        expect(result).toHaveProperty('ok');
      } catch (err) {
        throw new Error(`round ${round} (${source.name}) threw: ${err}`, { cause: err });
      }
      const ms = performance.now() - start;
      slowest = Math.max(slowest, ms);
      expect(ms, `round ${round} (${source.name}) took ${ms.toFixed(1)} ms`).toBeLessThan(
        MAX_MS_PER_ROUND,
      );
    }
    console.info(`fuzz: slowest round ${slowest.toFixed(1)} ms`);
  }, 120_000);
});
