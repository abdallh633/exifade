/**
 * Write the stripped version of every valid fixture (and of damaged ones that can be
 * salvaged) to fixtures/stripped/, using the default options. The Python test (cli/tests/test_stripped_pixels.py) decodes these with
 * Pillow and checks that not one pixel changed. CI re-runs this and fails on any diff.
 *
 * Usage: npm run export-stripped
 */
import fs from 'node:fs';
import path from 'node:path';
import { stripMetadata } from '../src/core/strip/index.js';

const FIXTURES = path.resolve(import.meta.dirname, '../../fixtures');
const OUT = path.join(FIXTURES, 'stripped');

const expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));

fs.mkdirSync(OUT, { recursive: true });
// Start from an empty folder, so a removed fixture doesn't leave a stale file behind.
for (const name of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, name));

let failures = 0;
for (const [name, info] of Object.entries(expected)) {
  const input = new Uint8Array(fs.readFileSync(path.join(FIXTURES, 'images', name)));
  const result = await stripMetadata(input);
  // Damaged fixtures are exported only if they can be salvaged (truncated.jpg).
  if (!info.valid && !result.ok) continue;
  if (!result.ok || !result.bytes) {
    console.error(`FAILED ${name}: ${result.error} ${result.message}`);
    failures += 1;
    continue;
  }
  fs.writeFileSync(path.join(OUT, name), result.bytes);
  const labels = result.removed.map((r) => r.label).join(', ') || '-';
  console.log(`${name}: ${result.originalSize} -> ${result.cleanedSize} (${labels})`);
}

if (failures) process.exit(1);
