import { describe, expect, it } from 'vitest';
import { stripMetadata } from '../src/core/strip/index.js';
import { walk, walkJpeg } from '../src/core/walk.js';
import { concat, jpegSegment, loadFixture } from './stripHelpers.js';

/** Small deterministic PRNG (mulberry32), so failures can be replayed. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Flip a few random bytes, and sometimes truncate. */
function mutate(original, random) {
  let bytes = original.slice();
  const flips = 1 + Math.floor(random() * 8);
  for (let i = 0; i < flips; i += 1) {
    bytes[Math.floor(random() * bytes.length)] = Math.floor(random() * 256);
  }
  if (random() < 0.3) bytes = bytes.subarray(0, Math.floor(random() * bytes.length));
  return bytes;
}

const ROUNDS = 500;

describe.each([
  ['gps_full.jpg', 'jpeg', 1],
  ['text_chunks.png', 'png', 2],
  ['exif.webp', 'webp', 3],
])('fuzz %s', (name, type, seed) => {
  it(`${ROUNDS} mutated copies never throw, never hang, and ok outputs are well-formed`, async () => {
    const original = loadFixture(name);
    const random = rng(seed);
    let okCount = 0;
    for (let round = 0; round < ROUNDS; round += 1) {
      const input = mutate(original, random);
      const started = performance.now();
      const r = await stripMetadata(input);
      const elapsed = performance.now() - started;
      expect(elapsed, `round ${round}`).toBeLessThan(200);
      expect(typeof r.ok).toBe('boolean');
      if (r.ok && r.method === 'lossless') {
        okCount += 1;
        const again = walk(r.bytes, r.type);
        expect(again?.malformed, `round ${round}`).toBe(false);
        expect(again.trailer).toBeNull();
      } else if (!r.ok) {
        expect(r.bytes).toBeNull();
      }
    }
    // Most single-byte flips land in image data, so many rounds still clean fine.
    expect(okCount).toBeGreaterThan(0);
  });
});

describe('performance', () => {
  it('strips a ~20 MB JPEG in under 300 ms', async () => {
    const clean = loadFixture('clean.jpg');
    const parts = walkJpeg(clean).parts;
    const sos = parts.find((p) => p.label === 'SOS');
    const eoi = parts.find((p) => p.label === 'EOI');
    const head = clean.subarray(0, sos.offset + sos.length);
    // 20 MB of scan data without any 0xFF byte (so it stays valid entropy data).
    const scan = new Uint8Array(20 * 1024 * 1024).fill(0x55);
    const exif = loadFixture('gps_full.jpg');
    const exifPart = walkJpeg(exif).parts.find((p) => p.label === 'APP1:exif');
    const app1 = exif.subarray(exifPart.offset, exifPart.offset + exifPart.length);
    const big = concat(
      head.subarray(0, 2),
      app1,
      jpegSegment(0xfe, Uint8Array.of(1, 2, 3)),
      head.subarray(2),
      scan,
      clean.subarray(eoi.offset),
    );

    const started = performance.now();
    const r = await stripMetadata(big);
    const elapsed = performance.now() - started;
    expect(r.ok).toBe(true);
    expect(r.removed.map((x) => x.label)).toEqual(['APP1:exif', 'COM']);
    expect(r.cleanedSize).toBe(big.length - app1.length - 7);
    expect(elapsed).toBeLessThan(300);
  });
});
