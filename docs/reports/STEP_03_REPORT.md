# Step 03 Report — Metadata Reader

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete (the CI part of the housekeeping is checked only after the push; see section 4)
- Date: 2026-12-07
- Before starting: Step 02 was pushed (`d3d8e1c`), and its CI run was green.

## 2. What was built
- **`detectType`** (magic bytes only): jpeg, png, webp, gif, tiff, heic, avif, unknown.
- **`scanContainers`**: a bounds-checked walker for JPEG segments (including entropy-data scanning across progressive scans), PNG chunks and WebP RIFF chunks. It returns container labels, raw block offsets, trailer, malformed flag and notes, and never throws.
- **`sanitizeTiff`** (new, not in the step file; see Deviations): an EXIF/TIFF structure guard that neutralises entries with impossible counts before exifr sees them.
- **`readMetadata`**: one normalized `MetadataResult` per file. It uses exifr with raw values, falls back to the raw blocks (WebP EXIF/XMP), and reads JPEG COM and PNG tEXt/iTXt/zTXt/tIME itself.
- **Canonical key map** (`fieldKeys.js`), built from real exifr output.
- **Display formatting** (`format.js`): time-zone-free dates, GPS as degrees/minutes/seconds, binary sizes, number precision, 200-character limit, control characters removed.
- **Basic page**: a drop zone that is a real `<button>` and accepts drag & drop, the file picker and Ctrl+V paste. It has a 50 MB limit and shows one card per file. All file text is inserted with `textContent` (no HTML injection from metadata).
- **Tests**: file type, scanner, reader, formatting, TIFF guard, a 500-round fuzz test, and a jsdom card test.
- **Housekeeping**: CI actions moved to their current majors, and PROGRESS.md now notes that Step 01's CI was green.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/core/filetype.js` | `detectType(bytes)` |
| `web/src/core/scan.js` | `scanContainers(bytes, type)`, `MAX_STRUCTURES = 10000` |
| `web/src/core/tiff.js` | `sanitizeTiff(bytes, start?, end?)`: in-place EXIF guard, returns the problems it fixed |
| `web/src/core/fieldKeys.js` | `KEY_MAP`, `canonicalKey(source, rawKey)` |
| `web/src/core/format.js` | `formatValue`, `formatDateText`, `formatNumber`, `formatGpsTime`, `truncate`, `MAX_DISPLAY_LENGTH` |
| `web/src/core/reader.js` | `readMetadata(bytes)` → `MetadataResult` |
| `web/src/ui/dropzone.js` | `createDropzone({ onFiles })` |
| `web/src/ui/fileList.js` | `renderFileCard`, `renderErrorCard`, `formatSize`, `extensionMismatch` |
| `web/src/main.js` | Page wiring, 50 MB limit, `file.arrayBuffer()` → `readMetadata` → card |
| `web/src/styles/main.css` | Minimal readable styles, light/dark variables |
| `web/src/core/.gitkeep`, `web/src/ui/.gitkeep` | Removed (folders now have files); `core/strip/.gitkeep` stays |
| `web/tests/fixtures.js` | Test helper: `expected`, `fixtureNames`, `loadFixture(name)` (plain `Uint8Array`) |
| `web/tests/filetype.test.js` | 38 tests |
| `web/tests/scan.test.js` | 67 tests |
| `web/tests/reader.test.js` | 111 tests |
| `web/tests/format.test.js` | 11 tests |
| `web/tests/tiff.test.js` | 6 tests |
| `web/tests/scan.fuzz.test.js` | 1 test (500 rounds) |
| `web/tests/fileList.test.js` | 11 tests (jsdom) |
| `.github/workflows/ci.yml` | `actions/checkout@v7`, `actions/setup-node@v7`, `actions/setup-python@v7` |
| `docs/steps/STEP_03_reader.md` | Step file copied in from the pack |
| `docs/PROGRESS.md` | Step 01 CI note + Step 03 section |

## 4. Acceptance criteria
- [x] All web tests (incl. fuzz) and CLI tests pass; lint and build are clean: web 247/247, CLI 117/117, ESLint + Prettier + ruff clean, `npm run build` OK.
- [x] `containers`, `trailer`, GPS, thumbnail, orientation and fields match `expected.json` for every fixture. `reader.test.js` and `scan.test.js` loop over all 20 entries, with containers in the same order and trailers of length 19.
- [x] In the browser (`npm run dev`, Chromium in the app's browser pane). I passed the fixture files in with a synthetic drop event and a synthetic paste event, since an automated browser can't drag from the desktop.
  - `gps_full.jpg`: GPS 48.8584, 2.2945 (altitude 35 m), Make FakeCam / Model X100, BodySerialNumber + LensSerialNumber, Artist "Test User", DateTimeOriginal `2024-05-01 14:32:10`, "Embedded thumbnail found (2.1 KB)".
  - `jpeg_trailer.jpg`: "⚠️ Hidden data after the end of the image (19 bytes)".
  - `png_as_jpg.jpg`: "PNG · 5.0 KB · PNG file named .jpg".
  - `not_image.txt`: friendly error ("This doesn't look like an image MetaScrub can read…"). The page kept working: after that, pasting `exif.webp` and `truncated.jpg` produced two more correct cards.
  - The drop zone is a `<button>`, and the drop event's default action was prevented, so the browser doesn't open the file.
  - No console errors.
- [x] **Network: no requests when files are dropped or pasted.** `performance.getEntriesByType('resource')` showed 0 new entries after the drop and after the paste. The browser's network log shows only the dev server's page modules and the six fixture downloads I made myself to get test bytes, all before the drop.
  - ⚠️ Please still do the manual DevTools check with a real photo, as START_STEP_03 says.
- [x] The exifr → canonical key map is in the report (section 7).
- [x] `docs/PROGRESS.md` updated, `docs/reports/STEP_03_REPORT.md` written.
- [ ] *Housekeeping, after the push:* confirm that the Node 20 annotation is gone from the Actions run. The action versions were checked against GitHub (`checkout v7.0.1`, `setup-node v7.2.0`, `setup-python v7.1.0`, all `using: node24`), but CI hasn't run on this change yet.

## 5. Test results
- Web tests: 247 passed / 0 failed (`npm test`)
- CLI tests: 117 passed / 0 failed (`pytest cli`)
- Lint: clean (`npm run lint`, `prettier --check .`, `ruff check cli fixtures`, `ruff format --check cli fixtures`)
- Build: OK (`dist/assets/index-*.js` 93.4 kB, 33.6 kB gzip; exifr is most of it)

```
 Test Files  8 passed (8)
      Tests  247 passed (247)
117 passed in 2.15s
✓ built in 341ms
```

Fuzz timing (500 rounds, seed 1337): **slowest round 6.5 ms** (limit 200 ms). I also ran it with seeds 1, 42, 2026 and 99991: the slowest rounds were 33.1, 15.8, 28.2 and 25.8 ms, all passing.

## 6. Deviations from the plan
1. **New module `core/tiff.js` (EXIF structure guard).** The first fuzz run failed. Some mutated files took 350–1,060 ms per round, and all of that time was inside exifr (my scanner took under 1 ms). I looked at every slow input, and each one had an EXIF entry whose count claimed millions or billions of values (e.g. GPS tag 0x0002 with count 12,648,451) far past the end of the block; exifr loops over them. Raising the time limit would just hide a freeze on real damaged photos, which goes against the "never trust input files" rule. So `sanitizeTiff()` walks IFD0 → Exif/GPS/Interop IFDs → IFD1 with bounds checks, on a **copy** of the bytes. Entries whose values can't fit get count 0, unknown types get count 0, a broken sub-IFD pointer is reset to LONG×1, and an IFD entry count that can't fit is capped. Everything else is still read: a test corrupts GPSAltitude and checks that latitude/longitude still come through. The file is marked `malformed`, with "Damaged EXIF: …" notes. The slowest fuzz round dropped from 1,057 ms to 6.5 ms.
2. **exifr options differ from the example in the step file.** I use `reviveValues: false`, because with revived values exifr turned `DateTimeOriginal` into a `Date` in *local* time (it printed `2024-05-01T11:32:10Z` on this UTC+2 machine). Other non-default settings: `makerNote: false` (huge vendor blobs), `interop: false`, `multiSegment: true`, `jfif: true`, `ihdr: true`, `translateValues: true` (readable enum values such as "Rotate 90 CW", "inches").
3. **Orientation** comes from a reverse lookup of exifr's own value dictionary (`tagValues` ifd0 0x0112), because `translateValues` turns 6 into "Rotate 90 CW". It's not hard-coded.
4. **`thumbnailBytes` / `hasThumbnail`** come from `exifr.thumbnail()`, as asked. For the WebP fallback it's called on the raw TIFF block.
5. **PNG tEXt duplicates.** exifr puts PNG tEXt values into its `ihdr` block (e.g. `ihdr.Author`). Since the step asks me to read tEXt/iTXt myself, I drop the non-IHDR keys from exifr's `ihdr` block, so `Author` appears once (`source: 'png-text'`). There's a test for this.
6. **Small byte arrays** (8 bytes or fewer) are shown as numbers, not as `<binary, N bytes>`: `GPSVersionID` → `2.3.0.0`, `GPSAltitudeRef` → `0`. Larger binary values follow the spec.
7. **Extra field sources** beyond the example: `interop`, `jfif`, `ihdr`, `png-time` (PNG tIME). tIME's `value` is `2024-05-01T14:32:10` (matching `expected.json`), and its `display` is `2024-05-01 14:32:10`.
8. **Error states:** `bad_length.jpg` gives `ok: false, error: 'corrupt', malformed: true`, because nothing at all could be read from it. `truncated.jpg` stays `ok: true` with `malformed: true` and GPS. A well-formed file with no metadata (`clean.webp`) is `ok: true, error: null` with no fields.
9. **WebP edge cases** count as malformed: a RIFF size smaller than 12 bytes, or no chunks at all.
10. **Extra tests**: `format.test.js` and `tiff.test.js`, plus a hand-built progressive-JPEG case in `scan.test.js` (FF00 stuffing, RST marker, DHT between two SOS segments, EOI, trailer).

## 7. Important decisions and details for the next step
### exifr → canonical key map (final, from real exifr 7.1.3 output)
| Source | exifr key | Canonical key | Why |
|--------|-----------|---------------|-----|
| `exif` | `SerialNumber` | `BodySerialNumber` | EXIF tag 0xA431 is BodySerialNumber; exifr calls it SerialNumber |
| `iptc` | `Byline` | `By-line` | IPTC-IIM name has a hyphen |
| `iptc` | `BylineTitle` | `By-lineTitle` | same |
| `comment` | `COM` | `Comment` | JPEG COM is read by our own code; exifr ignores it |
| `xmp` | `ns:Name` (e.g. `dc:creator`, `xmp:CreatorTool`) | local name (`creator`, `CreatorTool`) | exifr returns XMP namespaces as separate top-level blocks |

Every other key keeps exifr's name. What exifr actually returned for the fixtures:
- **IFD0**: Make, Model, Software, Artist, Copyright, Orientation.
- **EXIF**: DateTimeOriginal, ImageUniqueID, SerialNumber, LensSerialNumber.
- **GPS**: GPSVersionID, GPSLatitudeRef/GPSLatitude, GPSLongitudeRef/GPSLongitude, GPSAltitudeRef/GPSAltitude, GPSTimeStamp, GPSDateStamp, plus the computed `latitude`/`longitude`. The computed values are used for `gps` and are not listed as fields.
- **IFD1**: Compression, XResolution, YResolution, ResolutionUnit, ThumbnailOffset, ThumbnailLength.
- **IPTC**: Byline, City, Country.
- **XMP**: `xmp.CreatorTool`, `dc.creator`, `xmpMM.History` (an object).
- **Not read by exifr at all**: JPEG COM, PNG iTXt/zTXt/tIME, and anything in WebP ("Unknown file format"). exifr does read PNG tEXt (into `ihdr`) and PNG eXIf.

### MetadataResult (as built)
```js
{
  ok, type, fileSize, malformed, error,     // error: 'unsupported' | 'corrupt' | null
  fields: [{ key, rawKey, value, display, source }],
  gps: { latitude, longitude, altitude } | null,   // altitude null if absent; negative if below sea level
  hasThumbnail, thumbnailBytes, orientation,       // orientation: 1-8 | null
  containers, trailer: { offset, length } | null, notes: string[]
}
```
- **`source` values:** `ifd0`, `exif`, `gps`, `ifd1`, `interop`, `iptc`, `xmp`, `jfif`, `ihdr`, `comment`, `png-text`, `png-time`.
- **`value` is raw:** strings, numbers, arrays, `Uint8Array`, and objects for XMP structures. Two exceptions: `GPSTimeStamp` is normalized to `"12:32:10"`, and dates stay as their raw EXIF text (`"2024:05:01 14:32:10"`). For the risk engine, match on `key` + `source`, and use `display` only for the UI.
- **Fallback notes** in `notes` say which path was used, e.g. `EXIF read directly from the raw WEBP:EXIF block` and `XMP read directly from the raw WEBP:XMP  block`.

### Scanner blocks (for the Step 06 stripper)
`scanContainers(bytes, type).blocks[i] = { label, offset, length, dataOffset, dataLength }`, where `offset`/`length` cover the **whole** segment or chunk:
- JPEG: from `FF xx`, length = 2 + length field.
- PNG: from the length field, length = 12 + data, CRC included.
- WebP: from the FourCC, length = 8 + size, **without** the pad byte.

`trailer = { offset, length }` is the bytes after EOI / IEND / the RIFF size.

### Limits and constants
- Scanner cap 10,000 segments/chunks.
- TIFF guard: 16 IFDs, 10,000 entries.
- Text decoding cap 100 KB per value; display cap 200 characters + "…".
- UI file limit 50 MB (`MAX_FILE_BYTES` in `main.js`; the core has no size limit of its own).

### Other details
- **Library facts:** exifr 7.1.3 imported as `import exifr from 'exifr'`. The XMP parser for the fallback is `exifr.segmentParsers.get('xmp').parse(string)`. exifr's dictionaries are `exifr.tagKeys` / `exifr.tagValues`.
- **Network:** the bundle contains exifr's `fetchUrlAsArrayBuffer` (a single `fetch(`), used only when exifr is given a URL string. MetaScrub never does that; the Step 09 CSP (`connect-src` limited to OSM tiles) will block it anyway. There's no `XMLHttpRequest` in the bundle.
- **UI safety:** all metadata and file names are rendered with `textContent`. A jsdom test checks that a comment like `<img src=x onerror=…>` stays plain text.
- **Test helper:** `loadFixture()` returns a plain `Uint8Array` copy (not a Node `Buffer`), to match what the browser's `file.arrayBuffer()` gives.

## 8. Known issues / TODO
- HEIC/AVIF/TIFF/GIF: `detectType` recognises them, but the scanner has no walker for them ("Container scan is not supported for heic"). exifr still reads HEIC/AVIF/TIFF metadata through `readMetadata`. There are no HEIC/AVIF fixtures, so that path is untested.
- The TIFF guard only runs on the TIFF inside JPEG APP1, PNG eXIf, WebP EXIF and whole TIFF files. Other exifr inputs (HEIC/AVIF) don't get it.
- The UI is deliberately plain. Styling, grouping into the Location/Device/Time/People categories, the map and risk badges are for Steps 04/05.
- Drag & drop and paste were tested with synthetic events in Chromium. A real drag from the file explorer, keyboard Enter/Space on the button (it's a native `<button>`, so it works by default) and other browsers weren't checked by hand.
- The JFIF and PNG IHDR technical fields are listed as fields too. The risk engine should ignore them.

## 9. Current project tree
```
.
├── .editorconfig, .gitattributes, .gitignore, ruff.toml
├── .github/workflows/ci.yml
├── CLAUDE.md, LICENSE, README.md
├── cli/ (README.md, pyproject.toml, metascrub_cli/, tests/)
├── docs/
│   ├── PROGRESS.md, PROJECT_PLAN.md
│   ├── reports/ (REPORT_TEMPLATE.md, STEP_01..03_REPORT.md)
│   └── steps/ (STEP_01_setup.md, STEP_02_fixtures.md, STEP_03_reader.md)
├── fixtures/ (README.md, expected.json, generate_fixtures.py, images/ — 20 files)
├── shared/rules.json
└── web/
    ├── eslint.config.js, index.html, package.json, package-lock.json, vite.config.js
    ├── public/favicon.svg
    ├── src/
    │   ├── main.js
    │   ├── core/ (fieldKeys.js, filetype.js, format.js, reader.js, scan.js, tiff.js, strip/.gitkeep)
    │   ├── styles/main.css
    │   └── ui/ (dropzone.js, fileList.js)
    └── tests/ (fixtures.js, fileList, filetype, format, reader, scan, scan.fuzz, smoke, tiff .test.js)
```

## 10. Versions
- Node v26.14.0, npm 11.21.3, Python 3.12.10
- vite 8.4.1, vitest 5.1.2, jsdom 31.0.1, eslint 10.16.0, prettier 3.10.2
- exifr 7.1.3, leaflet 1.9.4 (not used yet), jszip 3.10.2 (not used yet)
- Pillow 13.0.0, piexif 1.1.3, typer 0.29.3, rich 15.0.0, pytest 9.2.0, ruff 0.17.6
- GitHub Actions: checkout v7, setup-node v7, setup-python v7

## 11. Suggested commit message
`feat: metadata reader with magic-byte detection, container scanner and drop zone`
