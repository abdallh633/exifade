/**
 * TIFF/EXIF structure guard.
 *
 * EXIF data is a small TIFF file: a header ("II*\0" little-endian or "MM\0*" big-endian,
 * then a 4-byte offset to the first IFD), then IFDs (image file directories):
 *
 *   [2-byte entry count] then entries of 12 bytes each:
 *     [2-byte tag][2-byte type][4-byte count][4-byte value, or offset to the value]
 *   then a 4-byte offset to the next IFD (0 = none)
 *
 * A value bigger than 4 bytes lives at the offset. A damaged file can claim a count of
 * billions, which makes metadata libraries loop for a very long time. sanitizeTiff()
 * walks the IFDs with bounds checks and zeroes the count of any entry that can't fit,
 * so the rest of the (still readable) metadata can be parsed quickly.
 */

/** Bytes per value for TIFF types 1-13 (index = type). 0 = unknown type. */
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];

/** Tags whose value is an offset to another IFD. */
const IFD_POINTERS = new Map([
  [0x8769, 'Exif IFD'],
  [0x8825, 'GPS IFD'],
  [0xa005, 'Interop IFD'],
]);

const MAX_IFDS = 16;
const MAX_ENTRIES = 10000;

/**
 * Check the TIFF structure in bytes[start, end) and neutralise impossible entries
 * **in place** (pass a copy if the original must stay untouched).
 *
 * @param {Uint8Array} bytes
 * @param {number} [start=0]  where the TIFF header begins (offsets are relative to it)
 * @param {number} [end=bytes.length]
 * @returns {string[]} problems found and fixed (empty = structure looks fine)
 */
export function sanitizeTiff(bytes, start = 0, end = bytes.length) {
  const problems = [];
  const length = end - start;
  if (start < 0 || end > bytes.length || length < 8) return ['TIFF block is too short'];

  const view = new DataView(bytes.buffer, bytes.byteOffset + start, length);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return ['TIFF block has no valid byte-order mark'];
  const le = order === 0x4949;
  if (view.getUint16(2, le) !== 42) return ['TIFF block has no valid header'];

  const u16 = (/** @type {number} */ o) => view.getUint16(o, le);
  const u32 = (/** @type {number} */ o) => view.getUint32(o, le);

  /** @type {Array<{offset: number, name: string}>} */
  const queue = [{ offset: u32(4), name: 'IFD0' }];
  const visited = new Set();
  let entriesSeen = 0;

  while (queue.length && visited.size < MAX_IFDS) {
    const { offset, name } = /** @type {{offset: number, name: string}} */ (queue.shift());
    if (offset === 0 || visited.has(offset)) continue;
    visited.add(offset);
    if (offset + 2 > length) {
      problems.push(`${name} offset ${offset} is outside the EXIF block`);
      continue;
    }

    const count = u16(offset);
    const maxCount = Math.floor((length - offset - 2) / 12);
    const entries = Math.min(count, maxCount);
    if (count > maxCount) {
      problems.push(`${name} claims ${count} entries but only ${maxCount} fit`);
      view.setUint16(offset, entries, le);
    }

    for (let i = 0; i < entries && entriesSeen < MAX_ENTRIES; i++, entriesSeen++) {
      const entry = offset + 2 + i * 12;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const valueCount = u32(entry + 4);
      const unit = TYPE_SIZES[type] ?? 0;
      const tagHex = `0x${tag.toString(16).padStart(4, '0')}`;

      if (unit === 0) {
        problems.push(`${name} tag ${tagHex} has unknown type ${type}`);
        view.setUint32(entry + 4, 0, le);
        continue;
      }

      const pointerName = IFD_POINTERS.get(tag);
      if (pointerName) {
        if (valueCount !== 1 || unit !== 4) {
          problems.push(`${name} pointer ${tagHex} has type ${type} and count ${valueCount}`);
          view.setUint16(entry + 2, 4, le); // LONG
          view.setUint32(entry + 4, 1, le);
        }
        queue.push({ offset: u32(entry + 8), name: pointerName });
        continue;
      }

      const size = unit * valueCount;
      if (size > 4 && u32(entry + 8) + size > length) {
        problems.push(
          `${name} tag ${tagHex} claims ${valueCount} values past the end of the block`,
        );
        view.setUint32(entry + 4, 0, le);
      }
    }

    if (name === 'IFD0' && offset + 2 + entries * 12 + 4 <= length) {
      queue.push({ offset: u32(offset + 2 + entries * 12), name: 'IFD1' });
    }
  }
  if (entriesSeen >= MAX_ENTRIES) problems.push(`Stopped after ${MAX_ENTRIES} TIFF entries`);
  return problems;
}
