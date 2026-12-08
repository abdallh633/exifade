import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_INFLATED_BYTES, inflateCapped } from '../src/core/inflate.js';
import { readMetadata } from '../src/core/reader.js';
import { crc32 } from '../src/core/crc32.js';
import { loadFixture } from './fixtures.js';

const bytes = (/** @type {string} */ text) => new TextEncoder().encode(text);

/** clean.png with one extra chunk inserted after IHDR. */
function pngWith(/** @type {string} */ type, /** @type {Uint8Array} */ data) {
  const clean = loadFixture('clean.png');
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(bytes(type), 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  const out = new Uint8Array(clean.length + chunk.length);
  out.set(clean.subarray(0, 33));
  out.set(chunk, 33);
  out.set(clean.subarray(33), 33 + chunk.length);
  return out;
}

const concat = (/** @type {Uint8Array[]} */ ...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

describe('inflateCapped', () => {
  it('inflates zlib data', async () => {
    const result = await inflateCapped(new Uint8Array(deflateSync(bytes('hello'))));
    expect(result).toEqual({ bytes: bytes('hello'), truncated: false });
  });

  it.each([
    ['bytes after the end of the stream', concat(deflateSync(bytes('hello')), bytes('xx'))],
    ['a cut-off stream', new Uint8Array(deflateSync(bytes('hello')).subarray(0, -3))],
    ['data that is not zlib', Uint8Array.of(1, 2, 3, 4)],
  ])('returns null for %s', async (_name, data) => {
    expect(await inflateCapped(data)).toBeNull();
  });

  it('caps a 50 MB zip bomb at 100 KB, fast', async () => {
    const bomb = new Uint8Array(
      deflateSync(new Uint8Array(50 * 1024 * 1024).fill(65), { level: 9 }),
    );
    expect(bomb.length).toBeLessThan(100_000);
    const start = performance.now();
    const result = await inflateCapped(bomb);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(result?.truncated).toBe(true);
    expect(result?.bytes.length).toBe(MAX_INFLATED_BYTES);
  });
});

describe('compressed PNG text in the reader', () => {
  it('reads ztxt.png (zTXt Comment, compressed iTXt Author)', async () => {
    const result = await readMetadata(loadFixture('ztxt.png'));
    const fields = Object.fromEntries(result.fields.map((f) => [f.key, f]));
    expect(fields.Comment).toMatchObject({ source: 'png-text', value: 'compressed secret' });
    expect(fields.Author).toMatchObject({ source: 'png-text', value: 'Test User' });
  });

  it('caps a zTXt bomb and notes it', async () => {
    const bomb = new Uint8Array(
      deflateSync(new Uint8Array(50 * 1024 * 1024).fill(65), { level: 9 }),
    );
    const data = pngWith('zTXt', concat(bytes('Comment\0\0'), bomb));
    const result = await readMetadata(data);
    const comment = result.fields.find((f) => f.key === 'Comment');
    expect(String(comment?.value).length).toBe(MAX_INFLATED_BYTES);
    expect(result.notes.some((n) => n.includes('cut'))).toBe(true);
  });

  it('falls back to the placeholder when the text cannot be inflated', async () => {
    const data = pngWith('zTXt', concat(bytes('Comment\0\0'), Uint8Array.of(1, 2, 3, 4)));
    const result = await readMetadata(data);
    const comment = result.fields.find((f) => f.key === 'Comment');
    expect(comment).toMatchObject({ value: null, display: 'compressed text chunk' });
  });
});
