import { describe, expect, it } from 'vitest';
import { formatDateText, formatValue, toDms, truncate, withUnit } from '../src/core/format.js';

describe('formatValue', () => {
  it.each([
    ['2024:05:01 14:32:10', '2024-05-01 14:32:10'],
    ['2024:05:01 14:32:10+02:00', '2024-05-01 14:32:10+02:00'],
    ['2024:05:01', '2024-05-01'],
    ['2024-05-01T14:40:00', '2024-05-01 14:40:00'],
    ['not a date', 'not a date'],
  ])('formats date text %j', (input, output) => {
    expect(formatDateText(input)).toBe(output);
  });

  it('shows binary as a size', () => {
    expect(formatValue(new Uint8Array(500))).toBe('<binary, 500 bytes>');
    expect(formatValue(new ArrayBuffer(12))).toBe('<binary, 12 bytes>');
  });

  it('shows numbers with sensible precision', () => {
    expect(formatValue(2.2944999999999998)).toBe('2.2945');
    expect(formatValue(1 / 3)).toBe('0.333333');
    expect(formatValue(35)).toBe('35');
  });

  it('joins arrays and objects', () => {
    expect(formatValue(['a', 'b'])).toBe('a, b');
    expect(formatValue({ parseType: 'Resource', name: 'x', size: 2 })).toBe('name: x; size: 2');
  });

  it('shows XMP editing events as short text (shared/RULES.md)', () => {
    const event = {
      parseType: 'Resource',
      action: 'saved',
      when: '2024-05-01T14:40:00',
      softwareAgent: 'FakeEditor 2.0',
      changed: '/',
    };
    expect(formatValue(event)).toBe('saved with FakeEditor 2.0 (2024-05-01)');
    expect(formatValue({ action: 'saved', when: '2024-05-01T14:40:00' })).toBe(
      'saved (2024-05-01)',
    );
    expect(formatValue({ softwareAgent: 'FakeEditor 2.0' })).toBe('FakeEditor 2.0');
    expect(formatValue({ action: 'created' })).toBe('created');
    expect(formatValue([event, { action: 'converted', softwareAgent: 'Other' }])).toBe(
      'saved with FakeEditor 2.0 (2024-05-01), converted with Other',
    );
  });

  it('cuts long text to 200 characters with …', () => {
    const out = formatValue('x'.repeat(500));
    expect(out).toHaveLength(201);
    expect(out.endsWith('…')).toBe(true);
    expect(truncate('short')).toBe('short');
  });

  it('removes control characters', () => {
    expect(formatValue('a\u0000b\u0007c')).toBe('abc');
  });

  it('handles deeply nested values without blowing up', () => {
    const deep = { a: { b: { c: { d: { e: 1 } } } } };
    expect(formatValue(deep)).toBe('a: b: c: …');
  });
});

describe('withUnit', () => {
  it.each([
    ['GPSAltitude', '35', '35 m'],
    ['gpsaltitude', '35.5', '35.5 m'],
    ['GPSAltitude', '-12', '-12 m'],
    ['GPSImgDirection', '120', '120°'],
    ['FocalLength', '50', '50 mm'],
    ['GPSAltitude', '35 m', '35 m'], // already has a unit
    ['GPSAltitude', 'unknown', 'unknown'],
    ['GPSAltitude', '', ''],
    ['Make', '35', '35'], // no unit for this key
  ])('withUnit(%j, %j) → %j', (key, display, out) => {
    expect(withUnit(key, display)).toBe(out);
  });
});

describe('toDms', () => {
  it.each([
    [48.8584, 'lat', '48° 51′ 30.24″ N'],
    [2.2945, 'lon', '2° 17′ 40.2″ E'],
    [-33.8568, 'lat', '33° 51′ 24.48″ S'],
    [-151.2153, 'lon', '151° 12′ 55.08″ W'],
    [0, 'lat', '0° 0′ 0″ N'],
    [10.9999999, 'lat', '11° 0′ 0″ N'], // rounding never gives 60″
    [Number.NaN, 'lat', ''],
  ])('toDms(%j, %j) → %j', (value, axis, out) => {
    expect(toDms(value, axis)).toBe(out);
  });
});
