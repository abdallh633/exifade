/**
 * Write exifr's tag-number → name tables to cli/metascrub_cli/data/tag_names.json.
 *
 * The CLI parses EXIF and IPTC itself, but must use exactly the same field names as the
 * website (Pillow calls 0x0132 "DateTime", exifr calls it "ModifyDate"). Taking the names
 * from exifr guarantees that. Re-run after upgrading exifr; CI fails if the file is stale.
 *
 * Usage: npm run export-tag-names
 */
import fs from 'node:fs';
import path from 'node:path';
import exifr from 'exifr';

const OUT = path.resolve(import.meta.dirname, '../../cli/metascrub_cli/data/tag_names.json');

/** @param {Map<any, any>|undefined} map */
function sorted(map) {
  /** @type {Record<string, any>} */
  const table = {};
  if (!map) return table;
  for (const [tag, value] of [...map.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    table[String(tag)] = typeof value === 'string' ? value : { ...value };
  }
  return table;
}

const BLOCKS = ['ifd0', 'exif', 'gps', 'interop', 'iptc'];
// names: tag → field name; values: tag → { raw value → readable text } (translateValues)
const tables = {
  names: Object.fromEntries(BLOCKS.map((b) => [b, sorted(exifr.tagKeys.get(b))])),
  values: Object.fromEntries(BLOCKS.map((b) => [b, sorted(exifr.tagValues.get(b))])),
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(tables, null, 1) + '\n');
console.log(`Wrote exifr tag names and values to ${path.relative(process.cwd(), OUT)}`);
