import { describe, expect, it } from 'vitest';
import { readMetadata } from '../src/core/reader.js';
import { expected, fixtureNames, loadFixture } from './fixtures.js';

const results = new Map();
async function read(name) {
  if (!results.has(name)) results.set(name, await readMetadata(loadFixture(name)));
  return results.get(name);
}

const round4 = (n) => Math.round(n * 1e4) / 1e4;

describe('readMetadata against expected.json', () => {
  it.each(fixtureNames)('%s: GPS', async (name) => {
    const r = await read(name);
    const exp = expected[name];
    expect(r.gps !== null).toBe(exp.hasGps);
    if (exp.hasGps) {
      expect(round4(r.gps.latitude)).toBe(exp.gps.lat);
      expect(round4(r.gps.longitude)).toBe(exp.gps.lon);
    }
  });

  it.each(fixtureNames)('%s: thumbnail and orientation', async (name) => {
    const r = await read(name);
    expect(r.hasThumbnail).toBe(expected[name].hasThumbnail);
    expect(r.hasThumbnail).toBe(r.thumbnailBytes > 0);
    expect(r.orientation).toBe(expected[name].orientation);
  });

  it.each(fixtureNames)('%s: every expected field is present', async (name) => {
    const r = await read(name);
    for (const [key, value] of Object.entries(expected[name].fields)) {
      const match = r.fields.find((f) => f.key === key && String(f.value) === String(value));
      expect(match, `${key} = ${value}`).toBeDefined();
    }
  });

  it.each(fixtureNames)('%s: containers, trailer, type, size', async (name) => {
    const r = await read(name);
    expect(r.containers).toEqual(expected[name].containers);
    expect(r.trailer !== null).toBe(expected[name].trailer);
    expect(r.type).toBe(expected[name].type);
    expect(r.fileSize).toBe(loadFixture(name).length);
  });

  it.each(fixtureNames.filter((n) => expected[n].valid))(
    '%s: valid file reads cleanly',
    async (name) => {
      const r = await read(name);
      expect(r).toMatchObject({ ok: true, malformed: false, error: null });
    },
  );
});

describe('readMetadata on bad input', () => {
  it.each(['not_image.txt', 'garbage.jpg'])('%s → ok: false, unsupported', async (name) => {
    expect(await read(name)).toMatchObject({ ok: false, error: 'unsupported', type: 'unknown' });
  });

  it('truncated.jpg is malformed but its GPS is still found', async () => {
    const r = await read('truncated.jpg');
    expect(r.malformed).toBe(true);
    expect(r.ok).toBe(true);
    expect(round4(r.gps.latitude)).toBe(48.8584);
  });

  it('bad_length.jpg is malformed and reports corrupt', async () => {
    const r = await read('bad_length.jpg');
    expect(r.malformed).toBe(true);
    expect(r).toMatchObject({ ok: false, error: 'corrupt' });
  });

  it.each([new Uint8Array(0), new ArrayBuffer(3), null, undefined, 'text'])(
    'never throws for %j',
    async (input) => {
      await expect(readMetadata(/** @type {any} */ (input))).resolves.toMatchObject({ ok: false });
    },
  );

  it('accepts an ArrayBuffer', async () => {
    const bytes = loadFixture('gps_only.jpg');
    const r = await readMetadata(bytes.buffer);
    expect(r.gps).not.toBeNull();
  });
});

describe('thumbnailData', () => {
  it('gps_full.jpg: returns the JPEG thumbnail bytes', async () => {
    const r = await read('gps_full.jpg');
    expect(r.thumbnailData).toBeInstanceOf(Uint8Array);
    expect(r.thumbnailData.length).toBe(r.thumbnailBytes);
    expect([...r.thumbnailData.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    // A copy, not a view into the whole file.
    expect(r.thumbnailData.buffer.byteLength).toBe(r.thumbnailBytes);
  });

  it.each(['clean.jpg', 'with_xmp.jpg', 'not_image.txt'])('%s: null', async (name) => {
    expect((await read(name)).thumbnailData).toBeNull();
  });
});

describe('display values', () => {
  const display = async (name, key) =>
    (await read(name)).fields.find((f) => f.key === key)?.display;

  it('shows dates as 2024-05-01 14:32:10 regardless of time zone', async () => {
    expect(await display('gps_full.jpg', 'DateTimeOriginal')).toBe('2024-05-01 14:32:10');
    expect(await display('text_chunks.png', 'tIME')).toBe('2024-05-01 14:32:10');
  });

  it('formats GPS values', async () => {
    expect(await display('gps_full.jpg', 'GPSLatitude')).toBe('48° 51′ 30.24″');
    expect(await display('gps_full.jpg', 'GPSTimeStamp')).toBe('12:32:10');
    expect(await display('gps_full.jpg', 'GPSVersionID')).toBe('2.3.0.0');
    expect((await read('gps_full.jpg')).gps.altitude).toBe(35);
  });

  it('labels sources', async () => {
    const sourceOf = async (name, key) =>
      (await read(name)).fields.find((f) => f.key === key)?.source;
    expect(await sourceOf('with_comment.jpg', 'Comment')).toBe('comment');
    expect(await sourceOf('text_chunks.png', 'Author')).toBe('png-text');
    expect(await sourceOf('with_iptc.jpg', 'By-line')).toBe('iptc');
    expect(await sourceOf('with_xmp.jpg', 'creator')).toBe('xmp');
    expect(await sourceOf('gps_full.jpg', 'BodySerialNumber')).toBe('exif');
  });

  it('does not list PNG text twice (exifr ihdr text vs our own reader)', async () => {
    const authors = (await read('text_chunks.png')).fields.filter((f) => f.key === 'Author');
    expect(authors).toHaveLength(1);
  });

  it('notes the raw-block fallback for WebP', async () => {
    const notes = (await read('exif.webp')).notes.join('\n');
    expect(notes).toMatch(/EXIF read directly from the raw WEBP:EXIF block/);
    expect(notes).toMatch(/XMP read directly from the raw WEBP:XMP {2}block/);
  });
});
