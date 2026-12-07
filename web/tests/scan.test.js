import { describe, expect, it } from 'vitest';
import { detectType } from '../src/core/filetype.js';
import { scanContainers } from '../src/core/scan.js';
import { expected, fixtureNames, loadFixture } from './fixtures.js';

const TRAILER_LENGTH = 'SECRET-TRAILER-DATA'.length; // 19

function scan(name) {
  const bytes = loadFixture(name);
  return { bytes, result: scanContainers(bytes, detectType(bytes)) };
}

describe('scanContainers', () => {
  it.each(fixtureNames)('%s: containers match expected.json (same order)', (name) => {
    expect(scan(name).result.containers).toEqual(expected[name].containers);
  });

  it.each(fixtureNames)('%s: trailer detected exactly when expected', (name) => {
    const { bytes, result } = scan(name);
    if (expected[name].trailer) {
      expect(result.trailer).toEqual({
        offset: bytes.length - TRAILER_LENGTH,
        length: TRAILER_LENGTH,
      });
    } else {
      expect(result.trailer).toBeNull();
    }
  });

  it.each(fixtureNames.filter((n) => expected[n].valid))(
    '%s: valid file is not malformed',
    (name) => {
      expect(scan(name).result.malformed).toBe(false);
    },
  );

  it.each(['truncated.jpg', 'bad_length.jpg'])('%s is malformed and does not throw', (name) => {
    const { result } = scan(name);
    expect(result.malformed).toBe(true);
    expect(result.notes.length).toBeGreaterThan(0);
  });

  it('blocks point at the right bytes', () => {
    const { bytes, result } = scan('with_comment.jpg');
    const com = result.blocks.find((b) => b.label === 'COM');
    const text = new TextDecoder().decode(
      bytes.subarray(com.dataOffset, com.dataOffset + com.dataLength),
    );
    expect(text).toBe('secret comment');
    expect(bytes[com.offset]).toBe(0xff);
    expect(bytes[com.offset + 1]).toBe(0xfe);
    expect(com.length).toBe(com.dataLength + 4);
  });

  it('WebP EXIF block holds raw TIFF (starts with MM\\0*)', () => {
    const { bytes, result } = scan('exif.webp');
    const exif = result.blocks.find((b) => b.label === 'WEBP:EXIF');
    expect([...bytes.subarray(exif.dataOffset, exif.dataOffset + 4)]).toEqual([
      0x4d, 0x4d, 0, 0x2a,
    ]);
  });

  it('finds the EOI after progressive-style segments between scans', () => {
    // SOI, SOS(len 2) + data with FF00 and RST, DHT(len 2), SOS(len 2) + data, EOI, trailer
    const bytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0x00, 0x22, 0xff, 0xd3, 0x33, 0xff, 0xc4,
      0x00, 0x02, 0xff, 0xda, 0x00, 0x02, 0x44, 0xff, 0xd9, 0x99,
    ]);
    const result = scanContainers(bytes, 'jpeg');
    expect(result.malformed).toBe(false);
    expect(result.trailer).toEqual({ offset: 24, length: 1 });
  });

  it('flags a WebP whose RIFF size is larger than the file', () => {
    const bytes = loadFixture('exif.webp').slice();
    bytes[4] = 0xff;
    bytes[5] = 0xff;
    bytes[6] = 0xff;
    expect(scanContainers(bytes, 'webp').malformed).toBe(true);
  });

  it.each([
    ['empty jpeg', new Uint8Array([0xff, 0xd8]), 'jpeg'],
    ['empty png', new Uint8Array(8), 'png'],
    ['empty webp', new Uint8Array(12), 'webp'],
    ['nothing', new Uint8Array(0), 'jpeg'],
  ])('does not throw on %s', (_label, bytes, type) => {
    expect(() => scanContainers(bytes, type)).not.toThrow();
    expect(scanContainers(bytes, type).malformed).toBe(true);
  });

  it('notes unsupported containers instead of failing', () => {
    const result = scanContainers(new Uint8Array(20), 'heic');
    expect(result).toMatchObject({ containers: [], malformed: false });
    expect(result.notes[0]).toMatch(/not supported/);
  });
});
