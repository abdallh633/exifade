import { describe, expect, it, vi } from 'vitest';
import { MAX_THUMBNAIL_DATA_BYTES, readMetadata } from '../src/core/reader.js';
import { loadFixture } from './fixtures.js';

// A JPEG's EXIF block can't hold a thumbnail over 64 KB, so fake exifr's answer.
const fakeThumbnail = { value: null };
vi.mock('exifr', async (importOriginal) => {
  const real = (await importOriginal()).default;
  const thumbnail = (input, options) =>
    fakeThumbnail.value ? Promise.resolve(fakeThumbnail.value) : real.thumbnail(input, options);
  // exifr's export is read-only, so answer through a proxy instead of patching it.
  const wrapped = new Proxy({}, { get: (_, key) => (key === 'thumbnail' ? thumbnail : real[key]) });
  return { default: wrapped };
});

describe('thumbnailData size limit', () => {
  it('keeps thumbnails up to 256 KB', async () => {
    expect(MAX_THUMBNAIL_DATA_BYTES).toBe(256 * 1024);
    fakeThumbnail.value = new Uint8Array(MAX_THUMBNAIL_DATA_BYTES).fill(0xff);
    const r = await readMetadata(loadFixture('gps_full.jpg'));
    expect(r.thumbnailData?.length).toBe(MAX_THUMBNAIL_DATA_BYTES);
  });

  it('counts but does not keep bigger ones', async () => {
    fakeThumbnail.value = new Uint8Array(MAX_THUMBNAIL_DATA_BYTES + 1).fill(0xff);
    const r = await readMetadata(loadFixture('gps_full.jpg'));
    expect(r.hasThumbnail).toBe(true);
    expect(r.thumbnailBytes).toBe(MAX_THUMBNAIL_DATA_BYTES + 1);
    expect(r.thumbnailData).toBeNull();
  });
});
