# Step 03 — Metadata Reader (first real feature)

## Goal
Read **all** hidden metadata from an image in the browser and turn it into one **normalized** result that the rest of the app (risk engine, UI, stripper) uses. Add a basic page where you can drop a photo and see the list of fields. (Styling comes in Step 05; keep the UI simple and functional here.)

All code in `web/src/core/` is pure: it takes a `Uint8Array` and has no DOM.

## Context from Step 02 (read the report for details)
- Answer key: `fixtures/expected.json`. Every file has `type, valid, hasGps, gps, fields, hasThumbnail, orientation, containers, trailer`.
- **Container labels** must match the answer key exactly: `APP0`, `APP1:exif`, `APP1:xmp`, `APP2:icc`, `APP13:iptc`, `COM`, `PNG:<type>`, `WEBP:<FourCC>` (`"WEBP:XMP "` has a trailing space).
- `fields` in the answer key use **canonical names** (EXIF tag names; `By-line`/`City`/`Country` for IPTC; `CreatorTool`/`creator` for XMP; `Comment` for COM; PNG text keywords as written). exifr uses other names in some places, so a mapping is needed.
- `exif.webp`'s EXIF chunk starts with `MM\0*` (no `Exif\0\0` prefix).
- `truncated.jpg` is invalid **but still contains readable GPS**. The reader should still return that GPS and mark the file as malformed (a privacy tool must not ignore data just because the file is damaged).

## Tasks
### 1. File type — `web/src/core/filetype.js`
- `detectType(bytes) → 'jpeg' | 'png' | 'webp' | 'heic' | 'avif' | 'gif' | 'tiff' | 'unknown'`
- Magic bytes only, never the file name:
  - JPEG `FF D8 FF`
  - PNG `89 50 4E 47 0D 0A 1A 0A`
  - WebP `RIFF????WEBP`
  - GIF `GIF87a`/`GIF89a`
  - TIFF `II*\0`/`MM\0*`
  - HEIC/AVIF: `ftyp` at offset 4, with brand `heic`/`heix`/`mif1`/`msf1` → heic, `avif` → avif
- Safe on tiny inputs (0–11 bytes → `unknown`, never throws)

### 2. Container scanner — `web/src/core/scan.js`
`scanContainers(bytes, type) → { containers: string[], blocks: Block[], trailer: { offset, length } | null, malformed: boolean, notes: string[] }`
- `Block` = `{ label, offset, length, dataOffset, dataLength }`, so later steps (reader fallback, stripper) can find the raw bytes
- **JPEG:** walk the segments from SOI.
  - Label APPn segments by their content: `Exif\0\0` → `APP1:exif`, the XMP namespace → `APP1:xmp`, `ICC_PROFILE\0` → `APP2:icc`, `Photoshop 3.0\0` → `APP13:iptc`, others → `APPn`. `COM` → `COM`.
  - After SOS: scan the entropy data for the next marker (`FF` followed by anything other than `00` or `D0`–`D7`). If it's `D9` (EOI) → end. Otherwise it's another segment (progressive JPEGs have DHT/SOS between scans) → continue walking.
  - Bytes after EOI → `trailer`
- **PNG:** walk the chunks. Every chunk other than `IHDR`, `PLTE`, `IDAT` and `IEND` becomes `PNG:<type>`. Bytes after IEND → `trailer`.
- **WebP:** walk the RIFF chunks (sizes are little-endian, odd sizes are padded). Label the chunks other than `VP8 `/`VP8L`/`VP8X`/`ALPH`/`ANIM`/`ANMF` as `WEBP:<FourCC>`. Bytes past the RIFF size → `trailer`.
- **Every read is bounds-checked.** A length that points past the end → stop, set `malformed: true`, and keep what was found so far. Cap the walk at 10,000 segments/chunks. Never throw for bad input.
- The `containers` list matches `expected.json` for **every** fixture

### 3. Canonical field names — `web/src/core/fieldKeys.js`
- A map from exifr key names to canonical names (e.g. IPTC `byline` → `By-line`, `city` → `City`, `country` → `Country`), plus a `canonicalKey(source, rawKey)` function
- First print what exifr really returns for each fixture (a temporary debug script). Build the map from that, not from guesses. Record the final map in the report.

### 4. Reader — `web/src/core/reader.js`
`async readMetadata(bytes) → MetadataResult`
```js
{
  ok: true,                 // false only if nothing at all could be read (e.g. not an image)
  type: 'jpeg',
  fileSize: 10840,
  malformed: false,
  error: null,              // 'unsupported' | 'corrupt' | null
  fields: [
    { key: 'Make', rawKey: 'Make', value: 'FakeCam', display: 'FakeCam', source: 'ifd0' }
  ],
  gps: { latitude: 48.8584, longitude: 2.2945, altitude: 35 } | null,
  hasThumbnail: true,
  thumbnailBytes: 2345,
  orientation: 6 | null,     // null when the tag is absent
  containers: ['APP0', 'APP1:exif'],
  trailer: { offset, length } | null,
  notes: []
}
```
How it works:
1. `detectType`. If `unknown` → `{ ok: false, error: 'unsupported' }` (but still return the type and size).
2. `scanContainers`
3. `exifr.parse(bytes, { tiff: true, exif: true, gps: true, ifd1: true, xmp: true, iptc: true, icc: false, mergeOutput: false, ... })` inside try/catch
4. **Fallback for raw blocks:** if exifr found nothing for a block that the scanner saw (e.g. a WebP `EXIF` chunk, a PNG `eXIf` chunk, or the EXIF in `truncated.jpg`), slice that block's bytes and parse them directly as TIFF with exifr. Remove an `Exif\0\0` prefix first if it's there. Note which path was used in `notes`.
5. Read the JPEG `COM` text and the PNG `tEXt`/`iTXt` keyword/value pairs **yourself** from the scanner blocks (`source: 'comment'` / `'png-text'`). Decode `tEXt` as Latin-1 and `iTXt` as UTF-8, and skip compressed iTXt/zTXt values (record "compressed text chunk" as the display).
6. GPS: use exifr's decimal latitude/longitude (with the N/S/E/W sign applied), and round only for display
7. Thumbnail: `exifr.thumbnail()` → `hasThumbnail`, `thumbnailBytes`
8. Values for display:
   - **Dates:** show the raw EXIF text as `2024-05-01 14:32:10`, **independent of the time zone** (no `Date` conversion that shifts hours; the CI machine runs in UTC and I'm in UTC+2)
   - Binary values → `<binary, N bytes>`
   - Numbers with sensible precision
   - Long strings cut to 200 characters with `…`
   - Arrays joined
   - Skip huge technical blocks (e.g. MakerNote) as `<binary, N bytes>`
9. Never throw: a corrupt file → `ok` stays true if anything was read, `malformed: true`, `error: 'corrupt'` if nothing could be read

### 5. Basic page — `web/src/ui/dropzone.js`, `web/src/ui/fileList.js`, `web/src/main.js`
- A drop zone with drag & drop, a "Choose photos" button (`accept="image/*"`, `multiple`) and **paste** (Ctrl+V)
- The drop zone is a real `<button>`/focusable element: Enter/Space opens the picker
- Limit: 50 MB per file → a friendly message, skip the file
- Read files with `await file.arrayBuffer()`. **Never send them anywhere.**
- For each file, a simple card: name, detected type (mention it if it differs from the extension, e.g. "PNG file named .jpg"), size, "⚠️ damaged file" if malformed, a "⚠️ hidden data after end of image (N bytes)" line if there's a trailer, GPS if found, and the list of fields grouped by `source`
- Minimal CSS (readable, nothing more)
- The UI code only calls `readMetadata`. No parsing logic in `ui/`.

### 6. Tests — `web/tests/`
- `filetype.test.js`: every fixture's `type` matches `expected.json`. Tiny/empty inputs return `unknown`. `png_as_jpg.jpg` → png.
- `scan.test.js`: for **every** fixture, `containers` equals `expected.json` (same order), and the trailer is detected exactly when `trailer: true`, with the length 19 (`SECRET-TRAILER-DATA`). Bad files don't throw.
- `reader.test.js`, loop over `expected.json`:
  - `hasGps` + GPS to 4 decimals, `hasThumbnail`, `orientation`
  - Every key/value in `fields` is present in the result (compare canonical key + value as a string; extra fields in the result are fine)
  - Invalid files never throw. `not_image.txt`/`garbage.jpg` → `ok: false`, `error: 'unsupported'`. `truncated.jpg` → `malformed: true`, **GPS still found**. `bad_length.jpg` → `malformed: true`.
  - Date display is `2024-05-01 14:32:10`
- **Fuzz test** (`scan.fuzz.test.js`): 500 rounds of random byte flips/truncations of `gps_full.jpg`, `text_chunks.png` and `exif.webp`. `scanContainers` and `readMetadata` never throw and each round finishes in < 200 ms.
- Optional: one jsdom test that `fileList` renders a card from a fake `MetadataResult`

### 7. Small housekeeping
- CI warning from the Step 02 report: update `actions/checkout`, `actions/setup-node` and `actions/setup-python` to their current major versions (the ones that no longer run on the deprecated Node 20), and confirm the annotation is gone after the push
- Add a line to `docs/PROGRESS.md` that Step 01's CI did run green (the Step 01 report said it hadn't run yet)

## Acceptance criteria
- [ ] All web tests (incl. fuzz) and CLI tests pass; lint and build are clean
- [ ] `containers`, `trailer`, GPS, thumbnail, orientation and fields match `expected.json` for every fixture
- [ ] In the browser (`npm run dev`): dropping `gps_full.jpg` shows GPS 48.8584, 2.2945, Make/Model, serial numbers, Artist, date and "thumbnail found"; `jpeg_trailer.jpg` shows the hidden-data warning; `png_as_jpg.jpg` shows "PNG file named .jpg"; `not_image.txt` shows a friendly error and the page keeps working
- [ ] DevTools Network tab: **no requests** when files are dropped (check, and write it in the report)
- [ ] The exifr → canonical key map is in the report
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_03_REPORT.md` written

## Commit
`feat: metadata reader with magic-byte detection, container scanner and drop zone`
