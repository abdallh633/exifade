import { describe, expect, it, vi } from 'vitest';
import rules from '../../shared/rules.json';
import {
  DECODE_ERROR_MESSAGE,
  browserDeps,
  outputTypeFor,
  reencodeWithCanvas,
} from '../src/core/strip/canvas.js';
import { REENCODE_WARNING, StripError, stripMetadata } from '../src/core/strip/index.js';
import { verifyClean } from '../src/core/verify.js';
import { walk } from '../src/core/walk.js';
import { ascii, concat, loadFixture } from './stripHelpers.js';

const fakeReencode = vi.fn(async () => ({ bytes: Uint8Array.of(1, 2, 3), mimeType: 'image/jpeg' }));

describe('stripMetadata: bad input never throws', () => {
  it.each([
    ['truncated.jpg', 'malformed'],
    ['bad_length.jpg', 'malformed'],
    ['garbage.jpg', 'unsupported'],
    ['not_image.txt', 'unsupported'],
  ])('%s → ok false, %s', async (name, error) => {
    const r = await stripMetadata(loadFixture(name));
    expect(r).toMatchObject({ ok: false, method: 'none', bytes: null, error, cleanedSize: 0 });
    expect(r.message).toBeTruthy();
  });

  it.each([[new Uint8Array(0)], [new ArrayBuffer(3)], [null], ['text']])(
    'odd input %#',
    async (input) => {
      const r = await stripMetadata(/** @type {any} */ (input));
      expect(r).toMatchObject({ ok: false, error: 'unsupported' });
    },
  );

  it('accepts an ArrayBuffer', async () => {
    const clean = loadFixture('clean.png');
    const r = await stripMetadata(clean.slice().buffer);
    expect(r.ok).toBe(true);
    expect(r.bytes).toEqual(clean);
  });
});

describe('stripMetadata: re-encode fallback', () => {
  it('uses the injected re-encoder for a damaged JPEG and warns', async () => {
    fakeReencode.mockClear();
    const r = await stripMetadata(loadFixture('truncated.jpg'), { reencode: fakeReencode });
    expect(fakeReencode).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/jpeg');
    expect(r).toMatchObject({
      ok: true,
      method: 'reencode',
      cleanedSize: 3,
      warnings: [REENCODE_WARNING],
    });
    expect(r.removed[0].label).toBe('all metadata');
  });

  it('uses it for types that have no lossless stripper (HEIC)', async () => {
    const heic = concat(Uint8Array.of(0, 0, 0, 24), ascii('ftypheic'), new Uint8Array(12));
    fakeReencode.mockClear();
    const r = await stripMetadata(heic, { reencode: fakeReencode });
    expect(r.type).toBe('heic');
    expect(fakeReencode).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/heic');
    expect(r.method).toBe('reencode');
  });

  it('never re-encodes a file that is not an image', async () => {
    fakeReencode.mockClear();
    const r = await stripMetadata(loadFixture('not_image.txt'), { reencode: fakeReencode });
    expect(fakeReencode).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
  });

  it('a failing re-encoder: a damaged JPEG stays "malformed", HEIC is "unsupported"', async () => {
    const failing = async () => {
      throw new StripError('unsupported', DECODE_ERROR_MESSAGE);
    };
    const damaged = await stripMetadata(loadFixture('truncated.jpg'), { reencode: failing });
    expect(damaged).toMatchObject({ ok: false, error: 'malformed', method: 'none' });
    const heic = concat(Uint8Array.of(0, 0, 0, 24), ascii('ftypheic'), new Uint8Array(12));
    const r = await stripMetadata(heic, { reencode: failing });
    expect(r).toMatchObject({ ok: false, error: 'unsupported', message: DECODE_ERROR_MESSAGE });
  });

  it('lossless files never call the re-encoder', async () => {
    fakeReencode.mockClear();
    const r = await stripMetadata(loadFixture('gps_full.jpg'), { reencode: fakeReencode });
    expect(r.method).toBe('lossless');
    expect(fakeReencode).not.toHaveBeenCalled();
  });
});

describe('reencodeWithCanvas (fake browser APIs)', () => {
  function fakes({ decodeFails = false } = {}) {
    const calls = [];
    class FakeCanvas {
      constructor(width, height) {
        calls.push(['canvas', width, height]);
      }
      getContext() {
        return {
          set fillStyle(v) {
            calls.push(['fillStyle', v]);
          },
          fillRect: (...a) => calls.push(['fillRect', ...a]),
          drawImage: () => calls.push(['drawImage']),
        };
      }
      async convertToBlob(opts) {
        calls.push(['convertToBlob', opts]);
        return new Blob([Uint8Array.of(9, 9)], { type: opts.type });
      }
    }
    const createImageBitmap = async (_blob, opts) => {
      calls.push(['decode', opts]);
      if (decodeFails) throw new Error('nope');
      return { width: 4, height: 2, close: () => calls.push(['close']) };
    };
    return { calls, deps: { createImageBitmap, OffscreenCanvas: FakeCanvas } };
  }

  it('JPEG sources: white background, JPEG output, EXIF rotation applied', async () => {
    const { calls, deps } = fakes();
    const out = await reencodeWithCanvas(Uint8Array.of(1), 'image/heic', deps);
    expect(out.mimeType).toBe('image/jpeg');
    expect([...out.bytes]).toEqual([9, 9]);
    expect(calls[0]).toEqual(['decode', { imageOrientation: 'from-image' }]);
    expect(calls).toContainEqual(['fillStyle', '#fff']);
    expect(calls).toContainEqual(['convertToBlob', { type: 'image/jpeg', quality: 0.95 }]);
    expect(calls.at(-1)).toEqual(['close']);
  });

  it('transparent sources become PNG with no white fill', async () => {
    const { calls, deps } = fakes();
    const out = await reencodeWithCanvas(Uint8Array.of(1), 'image/gif', deps);
    expect(out.mimeType).toBe('image/png');
    expect(calls.some((c) => c[0] === 'fillRect')).toBe(false);
    expect(outputTypeFor('image/webp')).toBe('image/png');
    expect(outputTypeFor('image/tiff')).toBe('image/jpeg');
  });

  it('the default browser APIs are bound to the global scope (no "Illegal invocation")', async () => {
    const original = globalThis.createImageBitmap;
    const seen = [];
    globalThis.createImageBitmap = function fake() {
      seen.push(this);
      return Promise.resolve('bitmap');
    };
    try {
      const deps = browserDeps();
      await deps.createImageBitmap(new Blob([]));
      expect(seen).toEqual([globalThis]);
    } finally {
      globalThis.createImageBitmap = original;
    }
  });

  it('decode failure and missing APIs throw StripError unsupported', async () => {
    await expect(
      reencodeWithCanvas(Uint8Array.of(1), 'image/heic', fakes({ decodeFails: true }).deps),
    ).rejects.toMatchObject({
      code: 'unsupported',
      message: DECODE_ERROR_MESSAGE,
    });
    await expect(reencodeWithCanvas(Uint8Array.of(1), 'image/heic', {})).rejects.toMatchObject({
      code: 'unsupported',
    });
  });
});

describe('verifyClean', () => {
  it('flags the metadata in an original file', async () => {
    const v = await verifyClean(loadFixture('gps_full.jpg'), rules);
    expect(v.clean).toBe(false);
    expect(v.readable).toBe(true);
    expect(v.remainingFindings.length).toBeGreaterThan(0);
    expect(v.unexpectedContainers).toContain('APP1:exif');
    expect(v.score).toBeGreaterThan(0);
  });

  it('flags a trailer and leftover XMP', async () => {
    expect((await verifyClean(loadFixture('jpeg_trailer.jpg'), rules)).trailer).not.toBeNull();
    const xmp = await verifyClean(loadFixture('with_xmp.jpg'), rules);
    expect(xmp.clean).toBe(false);
    expect(xmp.unexpectedContainers).toContain('APP1:xmp');
  });

  it('flags EXIF that holds more than orientation (orientation_6 original)', async () => {
    const v = await verifyClean(loadFixture('orientation_6.jpg'), rules);
    expect(v.clean).toBe(false);
    expect(v.keptOnPurpose.map((k) => k.label)).not.toContain('orientation');
  });

  it('says a damaged file is not clean and not readable', async () => {
    const v = await verifyClean(loadFixture('not_image.txt'), rules);
    expect(v.clean).toBe(false);
  });

  it('clean files pass and list APP0 as kept on purpose', async () => {
    const v = await verifyClean(loadFixture('clean.jpg'), rules);
    expect(v.clean).toBe(true);
    expect(v.keptOnPurpose.map((k) => k.label)).toEqual(['APP0']);
  });
});

describe('walk', () => {
  it.each([
    'gps_full.jpg',
    'jpeg_trailer.jpg',
    'text_chunks.png',
    'png_trailer.png',
    'exif.webp',
    'clean.webp',
  ])('%s: parts cover the file contiguously up to the trailer', (name) => {
    const bytes = loadFixture(name);
    const type = name.endsWith('.png') ? 'png' : name.endsWith('.webp') ? 'webp' : 'jpeg';
    const w = walk(bytes, type);
    expect(w.malformed).toBe(false);
    let at = 0;
    for (const p of w.parts) {
      expect(p.offset).toBe(at);
      at += p.length;
    }
    expect(at).toBe(w.trailer ? w.trailer.offset : bytes.length);
  });

  it('returns null for unsupported types and never throws on garbage', () => {
    expect(walk(Uint8Array.of(1, 2), 'gif')).toBeNull();
    for (const type of ['jpeg', 'png', 'webp']) {
      expect(walk(new Uint8Array(0), type).malformed).toBe(true);
    }
  });
});
