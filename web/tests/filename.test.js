import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_NAME_LENGTH,
  cleanFileName,
  sanitizeFileName,
  uniqueNames,
} from '../src/core/filename.js';

describe('cleanFileName', () => {
  it.each([
    ['holiday.jpg', 'image/jpeg', 'holiday_clean.jpg'],
    ['Holiday.JPEG', 'image/jpeg', 'Holiday_clean.JPEG'],
    ['photo.heic', 'image/jpeg', 'photo_clean.jpg'],
    ['photo.heic', 'image/png', 'photo_clean.png'],
    ['png_as_jpg.jpg', 'image/png', 'png_as_jpg_clean.png'],
    ['scan.webp', 'image/webp', 'scan_clean.webp'],
    ['noext', 'image/jpeg', 'noext_clean.jpg'],
    ['my.holiday.photo.png', 'image/png', 'my.holiday.photo_clean.png'],
    ['odd.', 'image/jpeg', 'odd_clean.jpg'],
    ['.jpg', 'image/jpeg', 'photo_clean.jpg'],
    ['photo.jpg', 'application/x-unknown', 'photo_clean.jpg'],
  ])('%s (%s) → %s', (name, mime, expected) => {
    expect(cleanFileName(name, mime)).toBe(expected);
  });

  it('removes illegal and control characters', () => {
    expect(cleanFileName('a/b\\c:d*e?f"g<h>i|j\u0000k\u001f\u007f.jpg', 'image/jpeg')).toBe(
      'abcdefghijk_clean.jpg',
    );
    expect(cleanFileName('../../etc/passwd.jpg', 'image/jpeg')).toBe('etcpasswd_clean.jpg');
  });

  it('trims dots and spaces', () => {
    expect(cleanFileName('  .. photo .. .jpg', 'image/jpeg')).toBe('photo_clean.jpg');
  });

  it('empty or all-illegal names become photo_clean.jpg', () => {
    for (const name of ['', '   ', '...', '???', '<>.jpg', null, undefined]) {
      expect(cleanFileName(/** @type {any} */ (name), 'image/jpeg')).toBe('photo_clean.jpg');
    }
  });

  it.each(['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'LPT9'])(
    'avoids the reserved name %s',
    (reserved) => {
      const out = cleanFileName(`${reserved}.jpg`, 'image/jpeg');
      expect(out).toBe(`${reserved}_clean.jpg`);
      const dotted = cleanFileName(`${reserved}.tar.jpg`, 'image/jpeg');
      expect(dotted).toBe(`_${reserved}.tar_clean.jpg`);
    },
  );

  it('does not touch names that only start like a reserved name', () => {
    expect(cleanFileName('console.jpg', 'image/jpeg')).toBe('console_clean.jpg');
    expect(cleanFileName('COM10.jpg', 'image/jpeg')).toBe('COM10_clean.jpg');
  });

  it('limits the length to 120 characters and keeps the extension', () => {
    const out = cleanFileName(`${'a'.repeat(300)}.jpeg`, 'image/jpeg');
    expect(out.length).toBe(MAX_FILE_NAME_LENGTH);
    expect(out.endsWith('_clean.jpeg')).toBe(true);
  });

  it('keeps unicode names readable and never splits an emoji', () => {
    expect(cleanFileName('Café à Paris 🌍.jpg', 'image/jpeg')).toBe('Café à Paris 🌍_clean.jpg');
    expect(cleanFileName('صورة العائلة.png', 'image/png')).toBe('صورة العائلة_clean.png');
    const long = cleanFileName(`${'🌍'.repeat(100)}.jpg`, 'image/jpeg');
    expect(long.length).toBeLessThanOrEqual(MAX_FILE_NAME_LENGTH);
    expect(long).toMatch(/^(🌍)+_clean\.jpg$/u);
  });
});

describe('sanitizeFileName', () => {
  it('leaves normal names alone', () => {
    expect(sanitizeFileName('IMG_0001 (1).jpg')).toBe('IMG_0001 (1).jpg');
  });
});

describe('uniqueNames', () => {
  it('numbers repeats, ignoring case', () => {
    expect(
      uniqueNames(['a_clean.jpg', 'a_clean.jpg', 'A_clean.JPG', 'b.png', 'a_clean.jpg', 'noext']),
    ).toEqual([
      'a_clean.jpg',
      'a_clean (2).jpg',
      'A_clean (3).JPG',
      'b.png',
      'a_clean (4).jpg',
      'noext',
    ]);
  });

  it('skips a number that is already taken', () => {
    expect(uniqueNames(['x (2).jpg', 'x.jpg', 'x.jpg'])).toEqual([
      'x (2).jpg',
      'x.jpg',
      'x (3).jpg',
    ]);
  });
});
