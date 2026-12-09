# Step 07 Report — Clean, Download, Batch ZIP & Web Worker

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-08

## 2. What was built
- **Web Worker engine**:
  - `core/worker.js` is a module worker. `core/engine.js` holds the shared request handler (ping / analyze / clean).
  - `ui/workerClient.js` gives `createEngine()`: promise calls matched by id, buffers transferred (zero-copy) both ways, one call at a time.
  - **Fallback**: if the worker can't be created, errors at start-up or doesn't answer a ping within 10 s, the same functions run on the main thread (dynamic import, logged once). If the worker crashes later, that call is rejected and later calls use the main thread.
  - If the worker has no `OffscreenCanvas`, it hands the file back and the page re-encodes it with a `<canvas>` adapter.
- **Analysis moved to the engine**: `main.js` calls `engine.analyze(await file.arrayBuffer())`. Cleaning reads `file.arrayBuffer()` again, so the original bytes aren't kept in memory.
- **Clean flow on the card**:
  - The 🧹 Clean button comes first in the actions. It's hidden for non-images and unsupported files.
  - States: idle → cleaning (spinner, disabled, `aria-busy`) → done | failed.
  - The done panel shows:
    - the verify badge (green only when `verify.clean === true`; otherwise orange with the remaining findings and blocks)
    - Removed (plain words + sizes)
    - Kept on purpose (ⓘ + reason)
    - Size, Method
    - warnings
    - before → after risk chips
    - ⬇ Download
  - The failed panel shows a friendly message + Try again.
  - The cleaned file is kept as a `Blob` on the card and released in `destroy()`.
- **Download**:
  - `ui/download.js` creates an object URL through the card's tracker, clicks a temporary `<a download>` and revokes the URL 1.5 s later.
  - `core/filename.js` builds safe names.
- **Options**:
  - `ui/options.js` shows a collapsed "⚙️ Cleaning options" panel above the results (hidden while there are no files).
  - The two checkboxes have hints and are saved in `localStorage` (`metascrub.options.v1`) inside try/catch.
  - Cards cleaned with other options show "Options changed: [Clean again]".
- **Batch**:
  - `core/batch.js`: `runBatch` works through items in order, one by one. It skips up-to-date ones, keeps going after failures, supports cancel and progress, and enforces the 100-file / 500 MB limits.
  - `ui/batchBar.js` sits inside the summary bar: Clean all, an `aria-live` status ("Cleaning 3 of 12…"), `<progress>`, Cancel, ⬇ Download all (ZIP).
- **ZIP**: `core/zip.js` lazy-loads `jszip` and uses STORE compression, unique names (`photo_clean (2).jpg`), a fixed entry date (2000-01-01 UTC) and the name `metascrub_cleaned_YYYY-MM-DD.zip`. Only verified-clean files go in; the status message says what was left out and why.
- **Focus fixes**:
  - Clear all → drop zone.
  - Fields table → its search box (or the panel).
  - Map → Load button → loading status → the map.
  - Clean result → its heading, with the panel scrolled into view.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/core/engine.js` (new) | `analyzeBuffer`, `cleanBuffer`, `handleRequest` (the worker protocol), `ownBuffer` |
| `web/src/core/worker.js` (new) | the module worker; passes `reencode` only if `OffscreenCanvas` + `createImageBitmap` exist |
| `web/src/core/filename.js` (new) | `cleanFileName`, `sanitizeFileName`, `extensionFor`, `uniqueNames` |
| `web/src/core/batch.js` (new) | `runBatch`, `checkBatchLimits`, limits |
| `web/src/core/zip.js` (new) | `makeZip`, `loadJsZip`, `zipFileName`, `ZIP_ENTRY_DATE` |
| `web/src/ui/workerClient.js` (new) | `createEngine`, `createWorkerRpc`, `domCanvasDeps`, `mainThreadReencoder` |
| `web/src/ui/cleanPanel.js` (new) | `renderCleanDone`, `renderCleanFailed`, `sizeChangeText`, `failureMessage`, texts |
| `web/src/ui/download.js` (new) | `downloadBlob` |
| `web/src/ui/options.js` (new) | `createOptionsStore`, `createOptionsPanel`, `sameOptions` |
| `web/src/ui/batchBar.js` (new) | `createBatchBar`, `zipNotes`, `batchResultText` |
| `web/src/ui/fileCard.js` | Clean button, states, result panel, download, stale options; new inputs `engine`, `getOptions`, `onStateChange` |
| `web/src/ui/summaryBar.js` | `extra` slot for the batch bar |
| `web/src/ui/map.js`, `metadataTable.js` | focus moves into the opened panel |
| `web/src/main.js` | engine, options, batch bar; analysis via the worker; focus after Clear all |
| `web/src/core/strip/index.js` | `mimeType` in `StripResult`; a damaged JPEG/PNG/WebP whose re-encode also fails stays `malformed` |
| `web/src/core/strip/canvas.js` | **bug fix**: `createImageBitmap` bound to the global scope |
| `web/src/core/verify.js` | adds `level` |
| `web/src/styles/components.css` | options, spinner, clean result, verify badge, batch bar |
| `web/vite.config.js` | `worker: { format: 'es' }` |
| `web/tests/*` | new: `filename`, `batch`, `zip`, `workerClient`, `options`, `cleanPanel`, `batchBar`, `focus`, `cleanFlow` (end-to-end); updated `strip.dispatch` |
| `docs/screenshots/step07-cleaned-card.png`, `step07-batch.png` | screenshots |

## 4. Acceptance criteria
- [x] **All web and CLI tests pass; lint and build are clean.** Web 617/617, CLI 151/151, ESLint, Prettier, ruff and `vite build` are all clean. `npm run export-stripped` leaves `fixtures/stripped` unchanged.
- [x] **Build output: the worker, `leaflet` and `jszip` are separate chunks; the main JS doesn't contain JSZip.**
  - Chunks: `worker-*.js` (115.6 kB), `jszip.min-*.js` (95.9 kB), `leaflet-src-*.js` (148.5 kB) and `engine-*.js` (99.8 kB, the main-thread fallback, only loaded if the worker fails).
  - The main `index-*.js` is 53.2 kB (was 123.7 kB). It contains no JSZip or exifr code, only the `import()` paths.
- [x] **All 7 manual browser checks done and recorded (dev + production preview).** See the table below.
- [x] **Re-dropping a downloaded cleaned file shows no findings.** `gps_full_clean.jpg` → "LOW 0/100", "✅ No hidden personal data found in this photo", 0 findings (dev and production).
- [x] **Screenshots**: `docs/screenshots/step07-cleaned-card.png` (done state) and `step07-batch.png` (options open, batch bar with Clean all / ZIP button and the ZIP status).
- [x] **`docs/PROGRESS.md` updated, this report written.**

### Manual browser checks
The browser pane in the Claude desktop app (Chromium) was used, with `npm run dev` (port 5179) and `npm run build && npm run preview` (port 4179, under `/metascrub/`).

How the tests were run:
- Files were dropped with a real `drop` event. The fixture bytes came from the dev server's `/@fs/` (the preview fetched them from the dev server).
- The pane doesn't save downloads to disk. So I recorded the exact Blob behind each Download link (captured at click time) and checked that.

| # | Check | Dev | Production preview |
|---|---|---|---|
| 1 | `gps_full.jpg` → Clean → ✅ Verified → Download → re-drop the download | ✅ 10.6 KB → 7.9 KB, `gps_full_clean.jpg` re-dropped: LOW 0/100, no findings | ✅ same |
| 2 | `orientation_6.jpg` → Clean → Download → upright | ✅ shown as 320×240 with "TOP" up, identical to the original (pixels stored 240×320 + orientation 6, checked with Pillow); "Keeps the photo upright" listed | ✅ 320×240, same kept list |
| 3 | 5+ files → Clean all → ZIP | ✅ 8 files (incl. a duplicate, `truncated.jpg`, `not_image.txt`): "Cleaning 1 of 7…" → "Cleaned 6 files. 1 file could not be cleaned: truncated.jpg." ZIP: 6 entries, `gps_full_clean.jpg` + `gps_full_clean (2).jpg`, method STORE, date 2000-01-01 00:00, note about the unverified file | ✅ 6 files, ZIP with 6 unique names |
| 4 | `truncated.jpg` → real canvas re-encode | ❌→✅ The first run showed the re-encoder **never worked in a real browser** (Step 06 bug, see Deviations). After the fix: Chrome's `createImageBitmap` rejects every incomplete JPEG (`InvalidStateError`), including `truncated.jpg`, a JPEG without EOI and one missing 600 bytes. So these show the clear failure "This file is damaged and can't be cleaned safely." The real canvas path does work: a GIF (no lossless stripper) was re-encoded **inside the worker** with OffscreenCanvas → `tiny_clean.png`, "Re-encoded ⚠️" + warning, ✅ verified clean | ✅ same (GIF re-encoded + verified, truncated → damaged message) |
| 5 | Large photo stays responsive | ✅ 16.7 MB JPEG (5000×4000 + gps_full EXIF): analysis 69 ms, clean 59 ms, spinner shown, **0 long tasks** on the main thread, longest frame gap 14 ms | ✅ analysis 84 ms, clean 51 ms, 0 long tasks, longest frame gap 14 ms |
| 6 | Worker loads, separate chunks, no console errors | ✅ worker from `/metascrub/src/core/worker.js?worker_file&type=module` | ✅ `/metascrub/assets/worker-*.js` (no 404, no fallback warning); `jszip.min-*.js` loaded only on the ZIP click; `leaflet-src-*.js` + `leaflet-*.css` only after "Load map"; **console empty** |
| 7 | No requests except the app's own files (OSM only after the map) | ✅ all requests to 127.0.0.1:5179 or `blob:`; no `https://` requests at all | ✅ only 127.0.0.1:4179 assets (+ the test harness's fixture fetches from :5179); `tile.openstreetmap.org` only after "Show on map" → "Load map" |

Also checked:
- Focus after Clear all is on the drop zone, and the options panel hides again.
- Toggling "Keep colour profile" shows "Options changed: Clean again" on a cleaned card; toggling it back removes the notice. The options are saved in localStorage.
- Focus after cleaning is on the "Cleaning result" heading, with the whole panel in view.
- Opening the map moves focus to the map box.

The dev console only showed `404` lines from my own first harness attempt, which used a wrong `/@fs/` path. They weren't from the app.

## 5. Test results
- Web tests: 617 passed / 0 failed (`npm test`, 31 files)
- CLI tests: 151 passed / 0 failed (`pytest cli`)
- Lint: clean (ESLint, Prettier, ruff check + format)
- Build: OK
```
 Test Files  31 passed (31)
      Tests  617 passed (617)
151 passed in 0.83s
✓ built in 281ms
```

## 6. Deviations from the plan
- **Step 06 bug fixed here**: `strip/canvas.js` passed `globalThis.createImageBitmap` unbound, so every real re-encode failed with "Illegal invocation" (the Step 06 tests used fakes). It's now bound, and a new test checks that the default browser APIs are called on the global scope.
- **Damaged files with a failing re-encode** now keep `error: 'malformed'` (→ "This file is damaged and can't be cleaned safely.") instead of `unsupported` (→ "Your browser can't open this format…", which was wrong for a damaged JPEG).
- **Damaged JPEGs can't be re-encoded in Chrome**: `createImageBitmap` refuses incomplete JPEGs, so check 4 ends with the clear failure message, not "Re-encoded". The canvas path was proven with a GIF instead.
- **Extra fields**: `StripResult.mimeType` (needed for the download extension of re-encoded files) and `VerifyResult.level` (for the after chip).
- **Worker protocol**: an extra `ping` op, used to detect start-up failure (404, syntax error) before any buffer is transferred, so the first file can still go to the fallback. `clean` replies may carry `needsReencode` + `buffer` when the worker has no canvas.
- **Batch bar placement**: it's a row inside the summary bar (shown for 2+ files), via a new `extra` slot. Limits apply to the files that will actually be cleaned (skipped ones don't count).
- **Clean button after success** reads "✓ Cleaned" and is disabled. Cleaning again happens through "Options changed: Clean again" or Try again.
- **ZIP note** also mentions files that were not cleaned yet, besides the "could not be verified clean" message.
- Shared core worker logic is in `core/engine.js` (pure, testable), with `worker.js` as a thin wrapper.

## 7. Important decisions and details for the next step
- `createEngine({ workerFactory?, loadFallback?, reencode?, readyTimeoutMs?, logger? })` → `{ analyze(buffer) → {result, report}, clean(buffer, options) → {strip, verify}, terminate(), mode() → Promise<'worker'|'fallback'> }`. Buffers passed in are **transferred** (detached afterwards).
- Card additions: `name`, `size`, `canClean`, `state` ('idle'|'cleaning'|'done'|'failed'), `cleaned` (`{blob, fileName, verified, options}`), `isStale`, `clean({focus})`, `download()`, `setCurrentOptions(options)`.
- `cleanFileName(originalName, mimeType)`: the extension follows the output type and keeps the user's spelling if it matches (`.JPEG`). Names are capped at 120 characters. A reserved stem gets a `_` prefix.
- Limits: 50 MB per file (Step 03), 100 files / 500 MB per batch.
- Security note for Step 09:
  - The build still contains exifr's unused URL `fetch` (worker chunk) and Vite's modulepreload `fetch` (same-origin, own files).
  - A CSP of `worker-src 'self'`, `img-src 'self' blob: data: https://tile.openstreetmap.org` and `connect-src 'self'` (blob downloads use `fetch` only in my test harness, not the app) should fit.

## 8. Known issues / TODO
- Damaged/incomplete JPEGs can't be cleaned in Chrome (the decoder refuses them). Safari/Firefox may differ; I didn't test them.
- Real downloads to disk weren't seen, because the browser pane doesn't save files. Please try the Download and ZIP buttons in your normal browser (the START_STEP_07 checklist).
- HEIC re-encoding depends on the browser being able to decode HEIC (Safari only); I didn't test it here.
- GitHub Support purge of old commit `9386eb6` (Step 04 clean-up) is still pending on GitHub's side.

## 9. Current project tree
```
.editorconfig  .gitattributes  .gitignore  CLAUDE.md  LICENSE  README.md  ruff.toml
.github/workflows/ci.yml
cli/        README.md  pyproject.toml  metascrub_cli/  tests/ (3 test files)
docs/       FORMAT_NOTES.md  PROGRESS.md  PROJECT_PLAN.md
            reports/ (template + STEP_01..07)   steps/ (STEP_01..07)
            screenshots/ (step05-*, step07-cleaned-card.png, step07-batch.png)
fixtures/   README.md  expected.json  generate_fixtures.py  images/ (20)  stripped/ (16)
shared/     RULES.md  rules.json  rules.schema.json
web/        index.html  package.json  vite.config.js  eslint.config.js  scripts/export-stripped.mjs
            src/main.js
            src/core/   batch crc32 engine filename filetype fieldKeys format reader risk scan
                        tiff verify walk worker zip  strip/(canvas common errors index jpeg
                        orientation png webp)
            src/ui/     batchBar cleanPanel dom download dropzone fieldNames fileCard fileList
                        findingsList map metadataTable options riskBadge summaryBar
                        thumbnailPreview workerClient
            src/styles/ variables base components layout
            tests/      31 test files + fixtures.js, uiHelpers.js, stripHelpers.js
```

## 10. Versions
Node 26.14.0, npm 11.21.3, Python 3.12.10. vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2, jsdom 31.0.1, Pillow 13.0.0, piexif 1.1.3, typer, rich, pytest 9.2.0, ruff 0.17.6.

## 11. Suggested commit message
`feat: clean and download flow with verification, batch zip, options and web worker`
