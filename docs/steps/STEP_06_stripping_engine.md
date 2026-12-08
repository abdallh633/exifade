# Step 06 — Stripping Engine (the core of MetaScrub)

## Goal
Remove metadata from JPEG, PNG and WebP **losslessly**, by rewriting the file structure without touching the compressed image data. Keep the photo upright (orientation) and its colours (ICC) by default. Then verify the result by re-reading it.

This step is **core only** (`web/src/core/`) + tests + a Python pixel check. **No UI changes.** The Clean button, download, ZIP and worker are Step 07.

Read `docs/PROJECT_PLAN.md` section 6 first.

## Context from earlier reports
- `scanContainers(bytes, type)` already walks JPEG segments (including progressive scans and EOI), PNG chunks and WebP chunks, with bounds checks, a 10,000 cap, trailer detection and `malformed`
- Fixture facts:
  - Pillow writes JPEG as SOI, APP0, APP1(EXIF), APP2(ICC), then DQT/SOF/DHT/SOS
  - `exif.webp` = VP8X(flags 0x0C), `VP8 `, `EXIF`, `XMP `, and its EXIF chunk starts with `MM\0*` (no `Exif\0\0`)
  - `text_chunks.png` = IHDR, tEXt, iTXt, tIME, eXIf, IDAT, IEND
  - The trailers are 19 bytes
- `readMetadata` gives `orientation` (1–8 | null)
- `assessRisk` gives `findings`

## Design rules
- Input `Uint8Array` → output a **new** `Uint8Array`. Never modify the input.
- Use `DataView` for numbers (JPEG/PNG big-endian, RIFF little-endian)
- Bad structure → throw `StripError` with `code: 'malformed' | 'unsupported'`. Only the dispatcher catches it.
- Build the output as a list of `subarray` slices + one final copy (fast for 20 MB files, no byte-by-byte loops)
- Every decision is recorded: `removed[]` and `kept[]` with a human-readable reason (the UI shows these in Step 07)

## Tasks

### 1. Shared walkers — refactor `web/src/core/scan.js`
- Pull the format walkers out into a module (e.g. `core/walk.js`): `walkJpeg(bytes)`, `walkPng(bytes)` and `walkWebp(bytes)` return the **full** structure list, not just the metadata containers
  - JPEG: every marker segment, each entropy-data range, EOI, trailer
  - PNG: every chunk, trailer
  - WebP: RIFF header, every chunk (with the pad byte), trailer
- `scanContainers` and the new strippers both use these walkers, so reading and cleaning always agree on the file layout
- All existing scan/reader/fuzz tests must still pass **unchanged**

### 2. JPEG stripper — `web/src/core/strip/jpeg.js`
`stripJpeg(bytes, { keepOrientation, keepColorProfile, orientation })` → `StripResult`

| Segment | Decision |
|---------|----------|
| SOI, DQT, SOF*, DHT, DAC, DRI, SOS + entropy data, RSTn, EOI | keep (image data) |
| APP0 `JFIF\0` | keep. If its thumbnail size bytes (Xthumb/Ythumb) are not 0, rewrite it as a 16-byte JFIF with the same version/units/density and no thumbnail |
| APP0 `JFXX\0` (JFIF extension = thumbnail) | drop |
| APP1 (EXIF, XMP, extended XMP, anything) | drop |
| APP2 `ICC_PROFILE\0` | keep if `keepColorProfile`, else drop |
| APP2 other (e.g. `MPF\0` multi-picture index, FlashPix) | drop (MPF points to images in the trailer, which we remove) |
| APP3–APP13 (incl. APP13 Photoshop/IPTC) | drop |
| APP14 `Adobe` | **keep** (needed for correct colours in CMYK/YCCK JPEGs) |
| APP15 | drop |
| COM | drop |
| Bytes after EOI (trailer: motion-photo video, extra images, hidden data) | drop |

- If `keepOrientation` and orientation is 2–8 → insert the minimal APP1 (task 5) right after APP0 (or after SOI if there's no APP0)
- A file that has no metadata and no trailer must come out **byte-identical** to the input

### 3. PNG stripper — `web/src/core/strip/png.js`
- Allowlist (copy byte-for-byte with the original CRC): `IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB sBIT pHYs bKGD acTL fcTL fdAT`, plus `iCCP` if `keepColorProfile`
- Drop everything else (`tEXt zTXt iTXt eXIf tIME` and unknown chunks), and drop the trailer after IEND
- If `keepOrientation` and orientation is 2–8 → add a minimal `eXIf` chunk (just the TIFF part from task 5, no `Exif\0\0` prefix) right before the first IDAT, with a correct CRC-32 (write a small table-based `crc32()` in `core/crc32.js`, and test it against known values, e.g. `crc32("IEND") === 0xAE426082`)

### 4. WebP stripper — `web/src/core/strip/webp.js`
- Drop the `EXIF` and `XMP ` chunks. Drop `ICCP` only if `!keepColorProfile`. Keep the image/animation chunks (`VP8 `, `VP8L`, `VP8X`, `ALPH`, `ANIM`, `ANMF`). Drop unknown chunks. Drop the trailer.
- VP8X flags byte (first data byte): clear `0x08` (EXIF) and `0x04` (XMP). Clear `0x20` (ICC) if ICCP was dropped. Leave alpha/animation bits alone.
- If `keepOrientation` and orientation is 2–8, and a VP8X exists → add a minimal `EXIF` chunk (TIFF bytes only, like the fixture's format) at the end, and set the EXIF flag again
- Keep the pad bytes correct, and **recalculate the RIFF size** (LE uint32 at offset 4 = total length − 8)

### 5. Minimal orientation EXIF — `web/src/core/strip/orientation.js`
- `buildOrientationTiff(orientation)` → 26 bytes:
  - `MM\0*`
  - IFD offset 8
  - 1 entry: tag 0x0112, type 3 (SHORT), count 1, value
  - next IFD offset 0
- `buildOrientationApp1(orientation)` → `FF E1 00 22` + `Exif\0\0` + the 26 TIFF bytes (34 = 2 length bytes + 6 + 26)
- Throws for orientation values outside 1–8
- Test: exifr reads it back as orientation N with no other tags

### 6. Dispatcher — `web/src/core/strip/index.js`
`stripMetadata(bytes, options = {})` → `StripResult`

```js
// options: { keepOrientation = true, keepColorProfile = true, orientation (from reader), reencode (injectable, Step 07) }
{
  ok: true,
  type: 'jpeg',
  method: 'lossless',               // 'lossless' | 'reencode' | 'none'
  bytes: Uint8Array,
  originalSize, cleanedSize,
  removed: [ { label: 'APP1:exif', bytes: 1234, description: 'EXIF metadata (camera, GPS, dates…)' },
             { label: 'trailer',  bytes: 19,   description: 'Hidden data after the end of the image' } ],
  kept:    [ { label: 'APP2:icc', reason: 'Colour profile keeps colours accurate' },
             { label: 'orientation', reason: 'Keeps the photo upright (rotation value only)' } ],
  warnings: [],
  error: null                        // 'unsupported' | 'malformed' | null
}
```

- jpeg/png/webp → the lossless stripper. On a `StripError('malformed')` → `ok: false, error: 'malformed'`, unless a `reencode` function was injected, in which case call it and return `method: 'reencode'` with the warning "Re-encoded: this file was damaged or in a format that can't be cleaned losslessly; quality may change slightly."
- heic/avif/gif/tiff → `reencode` if injected, otherwise `ok: false, error: 'unsupported'`
- unknown → `ok: false, error: 'unsupported'`
- `removed`/`kept` labels use the same container label style as `scanContainers`
- Async is fine (Step 07's reencode is async)

### 7. Canvas re-encode (browser only) — `web/src/core/strip/canvas.js`
`async reencodeWithCanvas(bytes, mimeType, deps = { createImageBitmap, OffscreenCanvas })`:
- `createImageBitmap(blob, { imageOrientation: 'from-image' })` (bakes in the rotation, so no orientation tag is needed)
- draw → `convertToBlob({ type, quality: 0.95 })`
- PNG output if the source type supports transparency (png/gif/webp/avif), JPEG otherwise
- Dependencies are injected so it can be unit-tested with fakes. Real browser use comes in Step 07.
- If decoding fails → throw `StripError('unsupported')` with the message "Your browser can't open this format. Try converting it to JPEG first, or use Safari for HEIC."

### 8. Verify — `web/src/core/verify.js`
`async verifyClean(cleanedBytes, rules)` → `{ clean, remainingFindings, unexpectedContainers, keptOnPurpose, trailer }`
- Re-run `readMetadata` → `assessRisk` on the cleaned bytes
- **Clean** means all of these are true:
  - no findings
  - no trailer
  - containers ⊆ the allowed set: `APP0`, `APP2:icc`, `APP14`, PNG: allowlisted chunks (`iCCP, sRGB, gAMA, cHRM, pHYs, sBIT, bKGD, tRNS, acTL, fcTL, fdAT`), `WEBP:ICCP`
  - plus an orientation-only EXIF (`APP1:exif` / `PNG:eXIf` / `WEBP:EXIF`) only if the reader shows it contains exactly the Orientation tag
- `keptOnPurpose` lists those allowed items with their reasons
- If not clean → list exactly what remains (so the UI can show a ⚠️)

### 9. Format notes — `docs/FORMAT_NOTES.md`
A clear, diagram-rich explanation of JPEG segments, PNG chunks and the WebP RIFF/VP8X flags. Include the keep/drop tables above, plus **why** each decision was made (JFXX/MPF/trailer/APP14). This is your interview study sheet.

### 10. Tests — `web/tests/strip.*.test.js`, `verify.test.js`, `crc32.test.js`
**For every valid fixture with metadata** (all options default):
- `verifyClean(result.bytes)` → `clean: true`, and `assessRisk` gives score 0
- **Image data unchanged:**
  - JPEG: the bytes from the first SOS through EOI are identical
  - PNG: the concatenated IDAT data is identical, and IHDR is identical
  - WebP: the `VP8 `/`VP8L`/`ALPH`/`ANMF` chunk payloads are identical
- `cleanedSize < originalSize`, and the sum of `removed[].bytes` makes sense

**Specific cases:**
- `clean.jpg`, `clean.png`, `clean.webp` → output **byte-identical** to the input, `removed: []`
- `with_icc.jpg`: GPS gone, APP2 ICC kept. With `keepColorProfile: false` → ICC also gone.
- `orientation_6.jpg`:
  - default → orientation 6 kept, GPS gone, verify clean, `keptOnPurpose` contains orientation
  - `keepOrientation: false` → no APP1 at all
- `with_xmp.jpg`, `with_iptc.jpg`, `with_comment.jpg` → their containers are gone
- `jpeg_trailer.jpg`, `png_trailer.png` → trailer gone, `removed` contains `trailer` with 19 bytes
- `text_chunks.png` → only IHDR, IDAT, IEND remain, and every chunk CRC in the output is valid (check with `crc32`)
- `exif.webp` → no EXIF/XMP chunks, VP8X flags have the EXIF/XMP bits cleared, the RIFF size is correct, and the output parses with `walkWebp`
- `gps_full.jpg` → the hidden thumbnail is gone (the reader says `hasThumbnail: false`)
- **Hand-built cases** (build the bytes in the test):
  - a JPEG with an APP0 JFIF thumbnail → rewritten without the thumbnail
  - a JPEG with an APP0 JFXX → dropped
  - a JPEG with an APP2 `MPF\0` → dropped
  - a JPEG with APP14 Adobe → kept
  - a PNG/WebP orientation 6 → minimal eXIf/EXIF added, and the CRC is valid
- **Idempotent:** stripping twice gives exactly the same bytes as stripping once
- **Input not modified:** compare a copy before and after
- **Bad input:** `truncated.jpg`, `bad_length.jpg`, `garbage.jpg`, `not_image.txt` → no exception, `ok: false` with an error (no reencode injected); with a fake reencode injected → `method: 'reencode'` + the warning

**Fuzz** (`strip.fuzz.test.js`): 500 rounds of byte flips/truncations of `gps_full.jpg`, `text_chunks.png` and `exif.webp`. `stripMetadata` never throws, each round < 200 ms. When it reports `ok: true`, the output must pass `walk*` without being malformed.

**Performance:** a synthetic ~20 MB JPEG (a fixture with a large COM-free padding, or a repeated-scan approach) strips in < 300 ms in Node

### 11. Python pixel check (independent proof) — `web/scripts/export-stripped.mjs` + `cli/tests/test_stripped_pixels.py`
- A Node script writes the stripped version of every valid fixture to `fixtures/stripped/` (committed), using the default options. Add an npm script: `npm run export-stripped`.
- pytest opens each original and stripped file with Pillow, decodes them, and asserts `original.tobytes() == stripped.tobytes()` and that the size and mode are the same. This proves with a second, independent decoder that **not one pixel changed**.
- The pytest also checks the stripped files have no EXIF/GPS (`getexif()` is empty, except Orientation for `orientation_6.jpg`) and no `info` text keys
- CI: add a check in the web job that `npm run export-stripped` produces no git diff (`git diff --exit-code fixtures/stripped`), so the committed files can't go stale

## Acceptance criteria
- [ ] All web tests (incl. strip fuzz and performance) and CLI tests (incl. pixel check) pass; lint and build are clean
- [ ] Every valid fixture strips to `clean: true` with identical image data
- [ ] The Pillow pixel comparison passes for every stripped file
- [ ] `clean.*` files come out byte-identical
- [ ] Manual check: open `fixtures/stripped/gps_full.jpg` and `orientation_6.jpg` in the browser. They look identical to the originals and upright.
- [ ] `docs/FORMAT_NOTES.md` written
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_06_REPORT.md` written (include a table: fixture → original size → cleaned size → removed labels)

## Commit
`feat: lossless metadata stripping for jpeg, png and webp with verification`
