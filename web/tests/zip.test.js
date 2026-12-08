import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { cleanFileName } from '../src/core/filename.js';
import { stripMetadata } from '../src/core/strip/index.js';
import { verifyClean } from '../src/core/verify.js';
import { ZIP_ENTRY_DATE, loadJsZip, makeZip, zipFileName } from '../src/core/zip.js';
import { loadFixture } from './fixtures.js';

async function cleaned(name) {
  const strip = await stripMetadata(loadFixture(name));
  return { name: cleanFileName(name, strip.mimeType), data: strip.bytes };
}

describe('makeZip', () => {
  it('stores 3 cleaned fixtures with unique names, fixed dates and no compression', async () => {
    const entries = [
      await cleaned('gps_full.jpg'),
      await cleaned('text_chunks.png'),
      { ...(await cleaned('gps_only.jpg')), name: 'gps_full_clean.jpg' }, // same name
    ];
    const { data, names } = await makeZip(entries);
    expect(names).toEqual([
      'gps_full_clean.jpg',
      'text_chunks_clean.png',
      'gps_full_clean (2).jpg',
    ]);

    const zip = await JSZip.loadAsync(data);
    const files = Object.values(zip.files);
    expect(files.map((f) => f.name)).toEqual(names);
    for (const [i, file] of files.entries()) {
      expect(file.dir).toBe(false);
      expect(file.date.getTime()).toBe(ZIP_ENTRY_DATE.getTime());
      expect(file._data.compression.magic).toBe('\x00\x00'); // STORE
      const bytes = await file.async('uint8array');
      expect(bytes).toEqual(entries[i].data);
      expect((await verifyClean(bytes, rules)).clean).toBe(true);
    }
  });

  it('can make an empty ZIP', async () => {
    const { data, names } = await makeZip([]);
    expect(names).toEqual([]);
    expect(Object.keys((await JSZip.loadAsync(data)).files)).toEqual([]);
  });

  it('lazy-loads JSZip', async () => {
    expect(await loadJsZip()).toBe(JSZip);
  });
});

describe('zipFileName', () => {
  it('uses the local date', () => {
    expect(zipFileName(new Date(2026, 11, 8, 23, 59))).toBe('metascrub_cleaned_2026-12-08.zip');
    expect(zipFileName(new Date(2027, 0, 5))).toBe('metascrub_cleaned_2027-01-05.zip');
  });
});
