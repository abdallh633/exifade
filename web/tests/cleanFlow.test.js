// End-to-end in Node (no DOM): every valid fixture → analyze → clean → verified clean →
// clean file name → into one ZIP, which is re-opened and checked again.
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { analyzeBuffer, cleanBuffer } from '../src/core/engine.js';
import { cleanFileName } from '../src/core/filename.js';
import { verifyClean } from '../src/core/verify.js';
import { makeZip } from '../src/core/zip.js';
import { expected, fixtureNames, loadFixture } from './fixtures.js';

const VALID = fixtureNames.filter((n) => expected[n].valid);

describe('analyze → clean → verify → name → ZIP', () => {
  it('works for every valid fixture', async () => {
    const entries = [];
    for (const name of VALID) {
      const { result, report } = await analyzeBuffer(loadFixture(name).buffer);
      expect(report.assessable, name).toBe(true);
      const { strip, verify } = await cleanBuffer(loadFixture(name).buffer, {
        orientation: result.orientation,
      });
      expect(strip.method, name).toBe('lossless');
      expect(verify.clean, name).toBe(true);
      expect(verify.score, name).toBe(0);
      entries.push({ name: cleanFileName(name, strip.mimeType), data: strip.bytes });
    }
    const { data, names } = await makeZip(entries);
    expect(names).toContain('png_as_jpg_clean.png');
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    const zip = await JSZip.loadAsync(data);
    for (const name of names) {
      const bytes = await zip.file(name).async('uint8array');
      expect((await verifyClean(bytes, rules)).clean, name).toBe(true);
    }
  });
});
