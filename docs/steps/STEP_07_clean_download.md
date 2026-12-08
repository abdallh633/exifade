# Step 07 — Clean, Download, Batch ZIP & Web Worker

## Goal
Connect the stripping engine to the website. After this step a user can: drop photos → see the risk → click **Clean** → see proof that the photo is clean → **download** it, or clean many photos at once and download a **ZIP**. Heavy work runs in a **Web Worker**, so the page never freezes.

## Context from earlier reports
- **Card** (Step 05): `createFileCard({name, size, result, report, categories, file, onRemove, loadLeaflet, urlApi, doc})` → `{element, result, report, destroy()}`
  - Put the Clean button **first** in `.card-actions` (a comment marks the spot). Panels go in `.card-panels`.
  - Use the card's `createUrlTracker` for every new object URL, so `destroy()` cleans them up
- **List:** `createFileList({onChange})`; `main.js` wires `onChange → summary.update(cards)`
- **Engine** (Step 06):
  - `stripMetadata(input, { keepOrientation, keepColorProfile, orientation, reencode })` → `Promise<StripResult>` with `{ ok, type, method, bytes, originalSize, cleanedSize, removed[{label, bytes, description}], kept[{label, reason}], warnings[], error, message }`
  - `reencodeWithCanvas(bytes, mimeType, deps?)` → `{bytes, mimeType}`. It uses OffscreenCanvas + createImageBitmap, so it works in a worker. `REENCODE_WARNING`, `DECODE_ERROR_MESSAGE`.
  - `verifyClean(bytes, rules)` → `{ clean, readable, remainingFindings, unexpectedContainers, keptOnPurpose, trailer, score }`. **Only say "clean" when `clean === true`.**
- Labels: trim the FourCC space for display (`WEBP:XMP ` → `WEBP:XMP`)
- Open TODOs from Step 05: focus after "Clear all" should go to the drop zone, and the production build (`vite preview` under `/metascrub/`) has never been checked in a browser

## Tasks
### 1. Worker — `web/src/core/worker.js` + `web/src/ui/workerClient.js`
- A module worker: `new Worker(new URL('../core/worker.js', import.meta.url), { type: 'module' })`
- Message protocol with request ids:
  - `{ id, op: 'analyze', buffer }` → `{ id, ok, result, report }`
  - `{ id, op: 'clean', buffer, options }` → `{ id, ok, strip, verify }`
  - Errors → `{ id, ok: false, error }`
- **Transfer** the `ArrayBuffer`s (zero-copy) in both directions: `postMessage(msg, [buffer])`
- The worker imports `readMetadata`, `assessRisk`, `stripMetadata`, `verifyClean`, `reencodeWithCanvas` and `../../shared/rules.json`. It passes `reencode` **only if** `OffscreenCanvas` exists in the worker.
- `workerClient.js`: `createEngine({ workerFactory })` → `{ analyze(arrayBuffer), clean(arrayBuffer, options), terminate() }`, with promise-based calls matched by id
  - **Fallback:** if creating the worker fails or it errors at startup, run the same functions on the main thread (dynamic import) and log once. Keep the interface identical.
  - Main-thread reencode fallback: if the worker had no `OffscreenCanvas`, do the re-encode on the main thread with a small adapter around a normal `<canvas>` (`toBlob`)
  - Calls are serialized (one at a time) to keep memory low
- Move the **analysis** in `main.js` to the engine too (`engine.analyze`), so big files don't block the page while being read
- Getting bytes for cleaning: read `card.file.arrayBuffer()` again when Clean is clicked (the original bytes are not kept in memory between analysis and cleaning)

### 2. Options — `web/src/ui/options.js`
- A small "Cleaning options" panel above the results (collapsed `<details>`):
  - ☑ **Keep photo rotation** (default on). Hint: "Prevents photos from appearing sideways. Only the rotation value is kept, nothing else."
  - ☑ **Keep colour profile** (default on). Hint: "Keeps colours accurate. Contains no personal data in normal photos."
- Stored in `localStorage` (key `metascrub.options.v1`), wrapped in try/catch (private mode / blocked storage → just use defaults)
- If options change **after** a card was cleaned, that card shows "Options changed: [Clean again]"

### 3. Clean flow on the card — `web/src/ui/cleanPanel.js` (+ changes in `fileCard.js`)
- **🧹 Clean** button, first in `.card-actions`. Hidden for non-images and for files with `error: 'unsupported'`.
- States: `idle → cleaning (spinner, button disabled, "Cleaning…") → done | failed`
- Call `engine.clean(buffer, { ...options, orientation: result.orientation })`
- **Done state** (a new panel at the top of `.card-panels`, and the card gets a `cleaned` class):
  - Verify badge:
    - `clean === true` → green **"✅ Verified clean: no personal data left"**
    - otherwise → orange **"⚠️ Some data could not be removed"** + a list of `remainingFindings`/`unexpectedContainers`
  - **Removed** list in plain words, from `removed[].description` with sizes: "EXIF metadata (camera, GPS, dates…) · 2.7 KB", "Hidden data after the end of the image · 19 B"
  - **Kept on purpose** (from `kept`/`keptOnPurpose`) with each reason, in a small muted list with an ⓘ
  - **Size:** `10.6 KB → 7.9 KB (−2.7 KB, −25%)`
  - **Method:** "Lossless ✓ (image data untouched)" or "Re-encoded ⚠️" + `REENCODE_WARNING`
  - Any `warnings[]` shown
  - **Before / after** row: `CRITICAL 100 → LOW 0` using the existing badge chip
  - **⬇ Download** button (primary)
- **Failed state:** a friendly message by error:
  - `malformed` without reencode → "This file is damaged and can't be cleaned safely."
  - `unsupported` → the `DECODE_ERROR_MESSAGE`
  - Plus a "Try again" button
- Focus moves to the done/failed panel heading after cleaning (accessibility)
- The cleaned bytes are kept as a `Blob` on the card (for download/ZIP), and released in `destroy()`

### 4. Download — `web/src/ui/download.js` + `web/src/core/filename.js`
- `cleanFileName(originalName, mimeType)`:
  - `holiday.jpg` → `holiday_clean.jpg`
  - re-encoded `photo.heic` → `photo_clean.jpg` (the extension follows the **output** type)
  - `noext` → `noext_clean.jpg`
- Sanitize (pure function, in `core/`):
  - remove the characters `/ \ : * ? " < > |` and control characters
  - trim dots/spaces
  - avoid Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`)
  - limit to 120 characters while keeping the extension
  - an empty result becomes `photo_clean.jpg`
- Download: `Blob` → object URL (via the tracker) → a temporary `<a download>` → click → remove → revoke after a short delay

### 5. Batch — `web/src/core/batch.js` (pure) + `web/src/ui/batchBar.js`
- In the summary bar (shown for 2+ files): **🧹 Clean all** and, once some are clean, **⬇ Download all (ZIP)**
- `runBatch(items, worker, { onProgress, signal })`:
  - processes items **one by one** (in order)
  - skips already-clean ones (unless options changed)
  - one failure doesn't stop the rest
  - returns `{ done, failed: [{name, error}], skipped }`
  - supports cancel via `AbortController`
- Progress: "Cleaning 3 of 12…" in an `aria-live="polite"` region + a `<progress>` element + a **Cancel** button
- Limits: max 100 files and 500 MB total per batch. Over the limit → a friendly message (process nothing).
- **ZIP** (`web/src/core/zip.js`):
  - **lazy-load** `jszip` with `import('jszip')` (it must be a separate chunk like Leaflet)
  - `compression: 'STORE'` (photos are already compressed)
  - `makeZip(entries)` with **unique names**: `photo_clean.jpg`, `photo_clean (2).jpg`, …
  - Fixed file dates inside the ZIP (e.g. `new Date(2000, 0, 1)` via JSZip's `date` option), so the ZIP itself doesn't leak when you cleaned the photos
  - ZIP name `metascrub_cleaned_YYYY-MM-DD.zip`
  - Only verified-clean files go in. If some aren't verified, say so: "2 files were not added because they could not be verified clean."

### 6. Small fixes from Step 05
- After "Clear all", move focus to the drop zone
- When a panel opens (table, map, clean result), move focus into it (its heading or first control)

### 7. Tests (jsdom + node)
- `filename.test.js`: all the rules above (reserved names, length, unicode names stay readable, extension by mime)
- `batch.test.js`: order kept, a failing item doesn't stop the others, skip-already-clean, cancel mid-way, progress callbacks, limits
- `zip.test.js` (node): build a ZIP from 3 cleaned fixtures (incl. two with the same name), re-open it with JSZip, check the unique names and that each file `verifyClean`s, and that every entry's date is the fixed date
- `workerClient.test.js`: with a **fake worker** (an object with `postMessage`/`onmessage`): ids matched, out-of-order replies, errors rejected, transfer list used, the fallback is used when the factory throws
- `cleanPanel.test.js` / `fileCard.test.js`: with a fake engine:
  - Clean → spinner → done panel with verify badge, removed list, size text, method label, before/after chips, download button
  - the "not verified" path shows ⚠️ and the remaining items
  - the failed path shows the friendly message + Try again
  - `destroy()` revokes the download URL
- `options.test.js`: defaults, persistence, broken localStorage (throws) still works, changed options mark cleaned cards
- An end-to-end-ish test in node (no DOM): for every valid fixture → `analyze` → `clean` → `verify.clean === true` → `cleanFileName` → into a ZIP

### 8. Real browser checks (manual, record the results in the report)
Do these with `npm run dev` **and** again with `npm run build && npm run preview` (production, under `/metascrub/`):
1. Drop `gps_full.jpg` → Clean → ✅ Verified → Download → **drop the downloaded file again** → "No hidden personal data found" ✅
2. Drop `orientation_6.jpg` → Clean → Download → the downloaded image is upright
3. Drop 5+ fixtures → Clean all → ZIP downloads → open the ZIP, every file is there with a unique name
4. Drop `truncated.jpg` → Clean → it uses the **real canvas re-encode** (Step 06 only tested this with fakes) → "Re-encoded ⚠️" + verified clean (or a clear failure message, and report which)
5. Drop a large photo (10–20 MB, e.g. from your phone) → the page stays responsive while cleaning (you can scroll / the spinner animates)
6. Production preview: the worker loads (no 404 under `/metascrub/`), Leaflet and JSZip load as separate chunks, and there are no console errors
7. Network tab during steps 1–3: **no requests** except the app's own files (and OSM tiles only if the map was opened)

## Acceptance criteria
- [ ] All web and CLI tests pass; lint and build are clean
- [ ] Build output: the worker, `leaflet` and `jszip` are separate chunks; the main JS doesn't contain JSZip
- [ ] All 7 manual browser checks done and recorded (dev + production preview)
- [ ] Re-dropping a downloaded cleaned file shows no findings
- [ ] Screenshots: `docs/screenshots/step07-cleaned-card.png` (the done state) and `step07-batch.png` (the batch progress or the ZIP button)
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_07_REPORT.md` written

## Commit
`feat: clean and download flow with verification, batch zip, options and web worker`
