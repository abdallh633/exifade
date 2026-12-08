import { describe, expect, it } from 'vitest';
import { crc32, crc32Text } from '../src/core/crc32.js';

describe('crc32', () => {
  it.each([
    ['', 0x00000000],
    ['IEND', 0xae426082], // every PNG ends with this CRC
    ['123456789', 0xcbf43926], // the standard CRC-32 check value
    ['The quick brown fox jumps over the lazy dog', 0x414fa339],
  ])('crc32(%j) = %s', (text, value) => {
    expect(crc32Text(text)).toBe(value);
  });

  it('can be continued over several pieces', () => {
    const all = crc32Text('IHDRdata');
    const part = crc32(new TextEncoder().encode('data'), crc32Text('IHDR'));
    expect(part).toBe(all);
  });

  it('matches the CRC of a real PNG chunk (clean.png IHDR)', async () => {
    const { loadFixture } = await import('./fixtures.js');
    const png = loadFixture('clean.png');
    const length = new DataView(png.buffer).getUint32(8);
    const stored = new DataView(png.buffer).getUint32(16 + length);
    expect(crc32(png.subarray(12, 16 + length))).toBe(stored);
  });
});
