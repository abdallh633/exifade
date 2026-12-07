import { describe, expect, it } from 'vitest';
import { formatDateText, formatValue, truncate } from '../src/core/format.js';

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
    expect(formatValue({ action: 'saved', when: '2024-05-01T14:40:00' })).toBe(
      'action: saved; when: 2024-05-01 14:40:00',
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
