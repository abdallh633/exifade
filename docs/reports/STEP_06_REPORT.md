# Step 06 Report — Stripping engine

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-08

## 2. What was built
- **Shared walkers** (`web/src/core/walk.js`): one walker per format that turns a file into a list of contiguous *parts* (JPEG markers/segments/entropy data, PNG chunks, WebP chunks) plus a trailer. `scan.js` was rewritten on top of it; all 401 earlier tests passed unchanged.
- **Lossless strippers** for JPEG, PNG and WebP that copy the image parts byte for byte (subarray slices, one final copy) and drop everything else, following the keep/drop tables in the step file.
- **Orientation**: a minimal EXIF block holding only Orientation (2–8) is written back so rotated photos stay upright; it's reused if already present, so stripping is idempotent.
- **Dispatcher** `stripMetadata()`: picks the stripper, never throws, never modifies the input, falls back to an injected re-encoder (canvas) for damaged/unsupported files with a warning.
- **Canvas re-encoder** (`strip/canvas.js`) with injectable `createImageBitmap`/`OffscreenCanvas`, unit-tested with fakes. Not wired to the UI yet (Step 07).
- **Verification** `verifyClean()`: re-reads the cleaned file with the normal reader + risk rules and an allow-list of containers.
- **CRC-32** for new PNG chunks.
- **Independent pixel proof**: `npm run export-stripped` → `fixtures/stripped/`; pytest decodes originals and stripped files with Pillow and compares `tobytes()`. CI re-exports and fails on a diff.
- **docs/FORMAT_NOTES.md**: diagrams of the three formats, keep/drop tables and the reasons (JFXX, MPF, trailer, APP14, orientation, VP8X flags).

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/core/walk.js` (new) | `walk(bytes, type)`, `walkJpeg/Png/Webp`, byte readers, `jpegLabel`, `MAX_STRUCTURES` |
| `web/src/core/scan.js` (rewritten) | `scanContainers` now built on `walk()`; same output as before |
| `web/src/core/crc32.js` (new) | `crc32(bytes, crc?)`, `crc32Text(text)` |
| `web/src/core/strip/errors.js` (new) | `StripError(code, message)`, code `'malformed'` or `'unsupported'` |
| `web/src/core/strip/common.js` (new) | `OutputBuilder`, `KEEP_REASONS`, removed-item descriptions, `addRemoved/addKept`, `requireWellFormed`, `wantsOrientation` |
| `web/src/core/strip/orientation.js` (new) | `buildOrientationTiff/App1`, `readTiffOrientation`, `minimalOrientationValue`, `detectOrientation` |
| `web/src/core/strip/jpeg.js` (new) | `stripJpeg(bytes, options)` |
| `web/src/core/strip/png.js` (new) | `stripPng`, `buildPngChunk`, `PNG_ALLOWED_CHUNKS` |
| `web/src/core/strip/webp.js` (new) | `stripWebp`, `buildWebpChunk`, `VP8X_FLAGS` |
| `web/src/core/strip/index.js` (new) | `stripMetadata(input, options)`, `REENCODE_WARNING`, `MIME_TYPES` |
| `web/src/core/strip/canvas.js` (new) | `reencodeWithCanvas(bytes, mimeType, deps?)`, `outputTypeFor`, `DECODE_ERROR_MESSAGE` |
| `web/src/core/verify.js` (new) | `verifyClean(bytes, rules)`, `ALLOWED_CONTAINERS` |
| `web/scripts/export-stripped.mjs` (new) | writes `fixtures/stripped/` |
| `web/package.json` | `export-stripped` script |
| `web/eslint.config.js` | Node globals for `scripts/**/*.mjs` |
| `web/tests/stripHelpers.js` (new) | shared test helpers (fixture lists, segment builders, `imageData`, `pngCrcsValid`) |
| `web/tests/strip.fixtures.test.js` (new) | every fixture: clean, score 0, same image data, sizes add up, idempotent; clean files byte-identical |
| `web/tests/strip.jpeg/png/webp.test.js` (new) | fixture-specific and hand-built cases per format |
| `web/tests/strip.orientation.test.js`, `crc32.test.js` (new) | exact bytes, exifr round-trip, known CRCs |
| `web/tests/strip.dispatch.test.js` (new) | bad inputs, re-encode fallback, canvas fakes, `verifyClean`, walker contiguity |
| `web/tests/strip.fuzz.test.js` (new) | 3 × 500 mutated files + 20 MB JPEG performance |
| `cli/tests/test_stripped_pixels.py` (new) | Pillow pixel comparison and no-metadata checks |
| `fixtures/stripped/*` (new, 16 files) | committed stripped fixtures |
| `.github/workflows/ci.yml` | web job: `npm run export-stripped` + `git diff --exit-code` + no untracked files |
| `docs/FORMAT_NOTES.md` (new) | format study sheet |
| `docs/steps/STEP_06_stripping_engine.md` (new) | the step file |

## 4. Acceptance criteria
- [x] All web tests (incl. strip fuzz and performance) and CLI tests (incl. pixel check) pass; lint and build are clean — web 525/525, CLI 151/151, ESLint/Prettier/ruff clean, `vite build` OK.
- [x] Every valid fixture strips to `clean: true` with identical image data — `strip.fixtures.test.js` (JPEG SOS→EOI, PNG IHDR+IDAT, WebP image payloads).
- [x] The Pillow pixel comparison passes for every stripped file — `test_stripped_pixels.py`, 16 files.
- [x] `clean.*` files come out byte-identical — also `png_as_jpg.jpg`; `removed` is empty.
- [x] Manual check — opened `fixtures/stripped/gps_full.jpg` and `orientation_6.jpg` in the browser pane next to the originals: identical and upright (orientation_6 shows the "TOP" arrow pointing up in both).
- [x] `docs/FORMAT_NOTES.md` written.
- [x] `docs/PROGRESS.md` updated, this report written with the size table (below).

### Size table (default options)
| Fixture | Original | Cleaned | Removed |
|---|---:|---:|---|
| clean.jpg | 8111 | 8111 | — |
| gps_full.jpg | 10840 | 8111 | APP1:exif (2729) |
| gps_only.jpg | 8257 | 8111 | APP1:exif (146) |
| device_only.jpg | 8199 | 8111 | APP1:exif (88) |
| orientation_6.jpg | 9725 | 9603 | APP1:exif (158); kept APP0 + 36-byte orientation APP1 |
| with_xmp.jpg | 8986 | 8111 | APP1:xmp (875) |
| with_iptc.jpg | 8177 | 8111 | APP13:iptc (66) |
| with_comment.jpg | 8129 | 8111 | COM (18) |
| with_icc.jpg | 8863 | 8717 | APP1:exif (146); kept APP2:icc |
| jpeg_trailer.jpg | 8276 | 8111 | APP1:exif (146), trailer (19) |
| clean.png | 5123 | 5123 | — |
| text_chunks.png | 5354 | 5123 | PNG:tEXt (28), PNG:iTXt (36), PNG:tIME (19), PNG:eXIf (148) |
| png_trailer.png | 5142 | 5123 | trailer (19) |
| exif.webp | 4150 | 3118 | WEBP:EXIF (182), WEBP:XMP (850) |
| clean.webp | 3100 | 3100 | — |
| png_as_jpg.jpg | 5123 | 5123 | — |
| truncated.jpg / bad_length.jpg | — | — | `ok: false`, `malformed` |
| garbage.jpg / not_image.txt | — | — | `ok: false`, `unsupported` |

## 5. Test results
- Web tests: 525 passed / 0 failed (`npm test`, 22 files)
- CLI tests: 151 passed / 0 failed (`pytest cli`)
- Lint: clean (ESLint, Prettier, `ruff check`, `ruff format --check`)
- Build: OK
```
 Test Files  22 passed (22)
      Tests  525 passed (525)
151 passed in 1.69s
✓ built in 615ms
```
`npm run export-stripped` run twice gives byte-identical files.

## 6. Deviations from the plan
- **Test file names**: the `verifyClean` tests live in `strip.dispatch.test.js` (with the dispatcher, canvas and walker tests) instead of a separate `verify.test.js`. Same coverage.
- **CI path**: the web job runs in `web/`, so the check is `git diff --exit-code -- ../fixtures/stripped`. I also added `test -z "$(git status --porcelain -- ../fixtures/stripped)"` so a new, uncommitted stripped file also fails CI.
- **WebP XMP label** is `WEBP:XMP ` (with the FourCC's trailing space), the same label the scanner already used in Step 03. The UI may want to trim it when displaying.
- **Simple WebP + orientation**: a WebP without VP8X can't hold EXIF. Instead of building a VP8X chunk (needs the canvas size from the bitstream), the stripper leaves the file unchanged and returns a warning. None of the fixtures hits this case.

## 7. Important decisions and details for the next step
- `stripMetadata(input: Uint8Array|ArrayBuffer, options?) → Promise<StripResult>`
  - options: `keepOrientation = true`, `keepColorProfile = true`, `orientation` (pass `metadata.orientation` from the reader to skip re-reading; read from the file if `undefined`), `reencode(bytes, mimeType) → {bytes, mimeType}`.
  - result: `{ ok, type, method: 'lossless'|'reencode'|'none', bytes|null, originalSize, cleanedSize, removed: [{label, bytes, description}], kept: [{label, reason}], warnings: string[], error: 'malformed'|'unsupported'|null, message }`.
  - Lossless types: jpeg, png, webp. Others (heic, avif, gif, tiff) and damaged files use `reencode` if given; otherwise `ok: false`. Non-images are never re-encoded.
- For Step 07, pass `reencode: (b, t) => reencodeWithCanvas(b, t)` and show `REENCODE_WARNING`. `reencodeWithCanvas` uses `OffscreenCanvas` + `createImageBitmap({imageOrientation: 'from-image'})`, so it works in a worker. PNG/GIF/WebP/AVIF sources → PNG, others → JPEG at quality 0.95 on a white background.
- `verifyClean(bytes, rules) → Promise<{clean, readable, remainingFindings, unexpectedContainers, keptOnPurpose, trailer, score}>`. Only say "clean" in the UI when `clean` is true.
- `stripMetadata` returns a new array even when nothing was removed.
- Performance: a 20 MB JPEG strips well under the 300 ms budget in Node; fuzz rounds are a few ms.

## 8. Known issues / TODO
- The canvas fallback is only tested with fakes; it needs a real browser check in Step 07.
- The orientation case for a simple (non-VP8X) WebP returns a warning instead of keeping the rotation (see Deviations).
- GitHub Support purge of the old commit `9386eb6` (private note, Step 04 clean-up) is still pending on GitHub's side.

## 9. Current project tree
```
.editorconfig  .gitattributes  .gitignore  CLAUDE.md  LICENSE  README.md  ruff.toml
.github/workflows/ci.yml
cli/        README.md  pyproject.toml  metascrub_cli/{__init__,main}.py
            tests/{test_fixtures,test_smoke,test_stripped_pixels}.py
docs/       FORMAT_NOTES.md  PROGRESS.md  PROJECT_PLAN.md
            reports/  (REPORT_TEMPLATE + STEP_01..06)
            steps/    (STEP_01..06)
            screenshots/
fixtures/   README.md  expected.json  generate_fixtures.py
            images/   (20 files)
            stripped/ (16 files)
shared/     RULES.md  rules.json  rules.schema.json
web/        index.html  package.json  package-lock.json  vite.config.js  eslint.config.js
            .prettierrc.json  .prettierignore  public/favicon.svg
            scripts/export-stripped.mjs
            src/main.js  src/core/  src/core/strip/  src/ui/  src/styles/
            tests/ (22 test files + fixtures.js, uiHelpers.js, stripHelpers.js)
```

## 10. Versions
Node 26.14.0, npm 11.21.3, Python 3.12.10. vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2, jsdom 31.0.1, Pillow 13.0.0, piexif 1.1.3, typer, rich, pytest 9.2.0, ruff 0.17.6.

## 11. Suggested commit message
`feat: lossless metadata stripping for jpeg, png and webp with verification`
