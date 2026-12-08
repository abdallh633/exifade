import { describe, expect, it, vi } from 'vitest';
import rules from '../../shared/rules.json';
import { readMetadata } from '../src/core/reader.js';
import { stripMetadata } from '../src/core/strip/index.js';
import { SALVAGE_WARNING, stripJpeg } from '../src/core/strip/jpeg.js';
import { buildOrientationApp1 } from '../src/core/strip/orientation.js';
import { verifyClean } from '../src/core/verify.js';
import { walkJpeg } from '../src/core/walk.js';
import {
  ascii,
  concat,
  imageData,
  jpegLabels,
  jpegSegment,
  jpegWith,
  loadFixture,
} from './stripHelpers.js';

const DEFAULTS = { keepOrientation: true, keepColorProfile: true, orientation: null };

describe('fixtures', () => {
  it('with_icc.jpg: GPS gone, ICC kept; keepColorProfile false removes ICC too', async () => {
    const r = await stripMetadata(loadFixture('with_icc.jpg'));
    expect(jpegLabels(r.bytes)).toContain('APP2:icc');
    expect(jpegLabels(r.bytes)).not.toContain('APP1:exif');
    expect((await readMetadata(r.bytes)).gps).toBeNull();
    expect(r.kept.map((k) => k.label)).toContain('APP2:icc');

    const noIcc = await stripMetadata(loadFixture('with_icc.jpg'), { keepColorProfile: false });
    expect(jpegLabels(noIcc.bytes)).not.toContain('APP2:icc');
    expect(noIcc.removed.map((x) => x.label)).toEqual(['APP1:exif', 'APP2:icc']);
    expect((await verifyClean(noIcc.bytes, rules)).clean).toBe(true);
  });

  it('orientation_6.jpg: keeps only orientation 6 by default', async () => {
    const r = await stripMetadata(loadFixture('orientation_6.jpg'));
    const meta = await readMetadata(r.bytes);
    expect(meta.orientation).toBe(6);
    expect(meta.gps).toBeNull();
    expect(meta.fields.filter((f) => f.source === 'ifd0').map((f) => f.key)).toEqual([
      'Orientation',
    ]);
    // Minimal APP1 right after APP0.
    expect(jpegLabels(r.bytes).slice(0, 3)).toEqual(['SOI', 'APP0', 'APP1:exif']);
    const app1 = walkJpeg(r.bytes).parts[2];
    expect(r.bytes.subarray(app1.offset, app1.offset + app1.length)).toEqual(
      buildOrientationApp1(6),
    );
    const verdict = await verifyClean(r.bytes, rules);
    expect(verdict.clean).toBe(true);
    expect(verdict.keptOnPurpose.map((k) => k.label)).toContain('orientation');
    expect(r.kept.map((k) => k.label)).toContain('orientation');
  });

  it('orientation_6.jpg with keepOrientation false: no APP1 at all', async () => {
    const r = await stripMetadata(loadFixture('orientation_6.jpg'), { keepOrientation: false });
    expect(jpegLabels(r.bytes).some((l) => l.startsWith('APP1'))).toBe(false);
    expect((await readMetadata(r.bytes)).orientation).toBeNull();
  });

  it('uses the orientation passed by the caller', async () => {
    const r = await stripMetadata(loadFixture('gps_only.jpg'), { orientation: 3 });
    expect((await readMetadata(r.bytes)).orientation).toBe(3);
  });

  it.each([
    ['with_xmp.jpg', 'APP1:xmp'],
    ['with_iptc.jpg', 'APP13:iptc'],
    ['with_comment.jpg', 'COM'],
  ])('%s: %s is gone', async (name, label) => {
    const r = await stripMetadata(loadFixture(name));
    expect(jpegLabels(loadFixture(name))).toContain(label);
    expect(jpegLabels(r.bytes)).not.toContain(label);
    expect(r.removed.map((x) => x.label)).toContain(label);
  });

  it('jpeg_trailer.jpg: the 19-byte trailer is gone', async () => {
    const r = await stripMetadata(loadFixture('jpeg_trailer.jpg'));
    expect(r.removed).toContainEqual({
      label: 'trailer',
      bytes: 19,
      description: 'Hidden data after the end of the image',
    });
    expect(walkJpeg(r.bytes).trailer).toBeNull();
    expect(r.bytes.at(-2)).toBe(0xff);
    expect(r.bytes.at(-1)).toBe(0xd9);
  });

  it('gps_full.jpg: the hidden thumbnail is gone', async () => {
    expect((await readMetadata(loadFixture('gps_full.jpg'))).hasThumbnail).toBe(true);
    const r = await stripMetadata(loadFixture('gps_full.jpg'));
    const meta = await readMetadata(r.bytes);
    expect(meta.hasThumbnail).toBe(false);
    expect(meta.thumbnailData).toBeNull();
  });
});

describe('hand-built segments', () => {
  it('APP0 JFIF with a thumbnail is rewritten as a 16-byte JFIF without it', () => {
    // "JFIF\0", version 1.02, units 1, density 72x72, a 2x1 RGB thumbnail (6 bytes).
    const data = concat(
      ascii('JFIF\0'),
      Uint8Array.of(1, 2, 1, 0, 72, 0, 72, 2, 1),
      Uint8Array.of(9, 9, 9, 8, 8, 8),
    );
    const input = jpegWith([], jpegSegment(0xe0, data));
    const r = stripJpeg(input, DEFAULTS);
    const app0 = walkJpeg(r.bytes).parts[1];
    expect(app0.label).toBe('APP0');
    expect(app0.length).toBe(18); // marker + 16-byte segment
    expect([...r.bytes.subarray(app0.dataOffset, app0.dataOffset + 14)]).toEqual([
      ...ascii('JFIF\0'),
      1,
      2,
      1,
      0,
      72,
      0,
      72,
      0,
      0,
    ]);
    expect(r.removed).toEqual([
      { label: 'APP0', bytes: 6, description: 'Thumbnail inside the JFIF header' },
    ]);
    expect(imageData(r.bytes, 'jpeg')).toEqual(imageData(input, 'jpeg'));
  });

  it('APP0 JFXX (JFIF extension thumbnail) is dropped', () => {
    const jfxx = jpegSegment(
      0xe0,
      concat(ascii('JFXX\0'), Uint8Array.of(0x10, 0xff, 0xd8, 0xff, 0xd9)),
    );
    const r = stripJpeg(jpegWith([jfxx]), DEFAULTS);
    expect(r.bytes).toEqual(loadFixture('clean.jpg'));
    expect(r.removed).toEqual([
      {
        label: 'APP0',
        bytes: jfxx.length,
        description: 'JFIF extension with an embedded thumbnail',
      },
    ]);
  });

  it('APP2 MPF (multi-picture index) is dropped', () => {
    const mpf = jpegSegment(0xe2, concat(ascii('MPF\0'), ascii('MM\0*'), new Uint8Array(8)));
    const r = stripJpeg(jpegWith([mpf]), DEFAULTS);
    expect(r.bytes).toEqual(loadFixture('clean.jpg'));
    expect(r.removed[0]).toMatchObject({
      label: 'APP2',
      description: 'Multi-picture index (points to extra images)',
    });
  });

  it('APP14 Adobe is kept', () => {
    const adobe = jpegSegment(0xee, concat(ascii('Adobe'), Uint8Array.of(0, 100, 0, 0, 0, 0, 1)));
    const input = jpegWith([adobe]);
    const r = stripJpeg(input, DEFAULTS);
    expect(r.bytes).toEqual(input);
    expect(r.kept.map((k) => k.label)).toContain('APP14');
  });

  it('other APP14, APP15, APP3 and extended-XMP APP1 are dropped', () => {
    const segments = [
      jpegSegment(0xee, ascii('NotAdobe')),
      jpegSegment(0xef, ascii('x')),
      jpegSegment(0xe3, ascii('meta')),
      jpegSegment(0xe1, ascii('http://ns.adobe.com/xmp/extension/\0...')),
    ];
    const r = stripJpeg(jpegWith(segments), DEFAULTS);
    expect(r.bytes).toEqual(loadFixture('clean.jpg'));
    expect(r.removed.map((x) => x.label)).toEqual(['APP14', 'APP15', 'APP3', 'APP1']);
  });

  it('fill bytes, RST markers and a second scan are copied as they are', () => {
    const clean = loadFixture('clean.jpg');
    const parts = walkJpeg(clean).parts;
    const sos = parts.find((p) => p.label === 'SOS');
    // Put a fill byte (FF) before the SOS marker.
    const input = concat(
      clean.subarray(0, sos.offset),
      Uint8Array.of(0xff),
      clean.subarray(sos.offset),
    );
    const r = stripJpeg(input, DEFAULTS);
    expect(r.bytes).toEqual(input);
  });

  it('inserts orientation after SOI when there is no APP0', () => {
    const clean = loadFixture('clean.jpg');
    const app0 = walkJpeg(clean).parts[1];
    const noApp0 = concat(clean.subarray(0, 2), clean.subarray(app0.offset + app0.length));
    const r = stripJpeg(noApp0, { ...DEFAULTS, orientation: 8 });
    expect(jpegLabels(r.bytes).slice(0, 3)).toEqual(['SOI', 'APP1:exif', 'DQT']);
  });

  it('never writes orientation 1 (the default) or bad values', () => {
    for (const orientation of [1, 0, 9, null, 2.5]) {
      const r = stripJpeg(loadFixture('clean.jpg'), { ...DEFAULTS, orientation });
      expect(r.bytes).toEqual(loadFixture('clean.jpg'));
    }
  });

  it('throws StripError("malformed") for a broken JPEG', () => {
    expect(() => stripJpeg(loadFixture('bad_length.jpg'), DEFAULTS)).toThrow(
      expect.objectContaining({ name: 'StripError', code: 'malformed' }),
    );
  });
});

describe('salvage of damaged JPEGs', () => {
  it('truncated.jpg: header cleaned, scan data kept, EOI added, verified clean', async () => {
    const original = loadFixture('truncated.jpg');
    const fakeReencode = vi.fn();
    const r = await stripMetadata(original, { reencode: fakeReencode });
    expect(r).toMatchObject({ ok: true, method: 'lossless-partial', warnings: [SALVAGE_WARNING] });
    expect(fakeReencode).not.toHaveBeenCalled(); // salvage comes before re-encoding
    expect(r.removed.map((x) => x.label)).toEqual(['APP1:exif']);
    expect((await readMetadata(original)).gps).not.toBeNull();
    expect((await readMetadata(r.bytes)).gps).toBeNull();
    expect((await verifyClean(r.bytes, rules)).clean).toBe(true);

    // The scan data before the cut is identical, and the file now ends with FF D9.
    const sos = walkJpeg(original).parts.find((p) => p.label === 'SOS');
    const cleanSos = walkJpeg(r.bytes).parts.find((p) => p.label === 'SOS');
    const tail = original.subarray(sos.offset);
    expect(r.bytes.subarray(cleanSos.offset, cleanSos.offset + tail.length)).toEqual(tail);
    expect(r.bytes.length).toBe(cleanSos.offset + tail.length + 2);
    expect([...r.bytes.subarray(-2)]).toEqual([0xff, 0xd9]);
    expect(walkJpeg(r.bytes).malformed).toBe(false);

    // Stripping the salvaged file again changes nothing.
    const again = await stripMetadata(r.bytes);
    expect(again.method).toBe('lossless');
    expect(again.bytes).toEqual(r.bytes);
  });

  it('keeps orientation when salvaging', () => {
    const r = stripJpeg(loadFixture('truncated.jpg'), { ...DEFAULTS, orientation: 6 });
    expect(jpegLabels(r.bytes).slice(0, 3)).toEqual(['SOI', 'APP0', 'APP1:exif']);
    expect(r.partial).toBe(true);
  });

  it('bad_length.jpg (damage before SOS) is still malformed', async () => {
    const r = await stripMetadata(loadFixture('bad_length.jpg'));
    expect(r).toMatchObject({ ok: false, error: 'malformed' });
  });

  it('a JPEG cut in the middle of a header segment is malformed', () => {
    const clean = loadFixture('clean.jpg');
    const dqt = walkJpeg(clean).parts.find((p) => p.label === 'DQT');
    for (const cut of [dqt.offset + 1, dqt.offset + 3, dqt.offset + 10]) {
      expect(() => stripJpeg(clean.subarray(0, cut), DEFAULTS)).toThrow(
        expect.objectContaining({ code: 'malformed' }),
      );
    }
  });

  it('a JPEG cut right after its SOS header gets an EOI and nothing else', () => {
    const clean = loadFixture('clean.jpg');
    const sos = walkJpeg(clean).parts.find((p) => p.label === 'SOS');
    const cut = clean.subarray(0, sos.offset + sos.length);
    const r = stripJpeg(cut, DEFAULTS);
    expect(r.bytes).toEqual(concat(cut, Uint8Array.of(0xff, 0xd9)));
  });
});
