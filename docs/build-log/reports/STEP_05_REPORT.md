# Step 05 Report — Results UI

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-07
- Before starting: Steps 03 + 04 were already committed and pushed (`48ff134`, CI green, no Node 20 warning). `docs/security-notes/` is git-ignored and not in the repo. (Background: that note was committed by mistake in the first Step 03+04 commit. That commit was rewritten and force-pushed, its CI run deleted, and a GitHub Support ticket was sent to purge the old commit `9386eb6` from GitHub's cache. That purge is still pending on GitHub's side.)

## 2. What was built
- **UI modules** (`web/src/ui/`), each small and DOM-only. `core/` stays pure.
  - `fileCard.js`: builds a card
  - `riskBadge.js`
  - `findingsList.js`
  - `metadataTable.js`
  - `fieldNames.js`: 80 friendly names, plus camelCase splitting for unknown keys
  - `thumbnailPreview.js`
  - `map.js`
  - `summaryBar.js`
  - `fileList.js`: the add/remove/clear list
  - `dom.js`: small helpers (`el`, `button`, `linkDisclosure`, `createUrlTracker`)
- **Card:**
  - Preview via `URL.createObjectURL(file)`, with an icon placeholder when the `<img>` fires `error` (e.g. HEIC in Chrome)
  - Name truncated with an ellipsis, full name in `title`; type, size and the "PNG file named .jpg" / damaged-file notes kept
  - Big badge: level text + `score/100` in level colours. Grey "Not an image" for unsupported files, "Unreadable" for corrupt ones.
  - Card has a thin level-coloured left border
- **Findings:**
  - In engine order, each row a `<button aria-expanded aria-controls>`: severity dot, icon, title, muted evidence, ▸ arrow
  - Expanding shows explanation + advice; the first finding starts open
  - No findings → "✅ No hidden personal data found in this photo"
- **Hidden thumbnail:**
  - `readMetadata` returns `thumbnailData`
  - The thumbnail finding row has a **[View]** button (next to the toggle, since buttons can't nest)
  - It shows the image only if the bytes start with `FF D8 FF`, with the required caption; otherwise "Thumbnail in unknown format"
  - `gps_full.jpg` shows the red "UNCROPPED" label
- **Metadata table:**
  - "▾ All N fields" button (`aria-expanded`), collapsed by default
  - Groups in engine order with icon + label headings, empty groups skipped, technical last in a collapsed `<details>`
  - Columns: friendly name with the original key in small muted monospace, then the value with its unit
  - Search box when N > 20: filters by friendly name, key or value; hides empty groups; opens "Technical details" while a search matches inside it; "No fields match"
- **Map:**
  - "🗺 Show on map" only when `result.gps` exists
  - First click shows the exact notice text with **Load map** / Cancel; consent is remembered for the page session (module variable)
  - Then `import('leaflet')` + `import('leaflet/dist/leaflet.css')`
  - OSM tile layer (`maxZoom: 19`, attribution with link to `/copyright`, `referrerPolicy: 'strict-origin-when-cross-origin'`)
  - `L.divIcon` with an inline SVG pin, zoom 16
  - Decimal + DMS coordinates and "Copy coordinates" (clipboard, with a fallback message)
  - `map.remove()` on destroy
- **Summary bar:**
  - Shown for 2+ files: "N photos · X reveal a location · Y has a serial number / have serial numbers · Z have hidden data", zero parts left out, singular/plural handled
  - Highest-level chip and "Clear all"
  - `aria-live="polite"` on the text
- **Units:** `withUnit(key, display)` in `core/format.js`, used in the table and in risk evidence (`gps-extra` → `35 m +2 more`). Documented in `shared/RULES.md` for the Python port.
- **Styles:**
  - Split into `variables.css`, `base.css`, `components.css`, `layout.css`
  - System font stack, max width 960px, cards with soft shadow and 12px radius, dashed drop zone with a hover/drag state
  - Dark variables kept (system setting)
  - Visible `:focus-visible` outline everywhere
  - `prefers-reduced-motion` turns transitions off
  - Phone layout (≤ 600px): badge under the title, full-width buttons, evidence under the finding title, table scrolls inside its own box
- **Page:** top bar ("🛡️ MetaScrub" + "GitHub ↗" link), hero text "See what your photos secretly reveal." + "🔒 Everything happens on your device. No uploads.", new drop zone text ("Drop photos here, paste, or [Choose photos]" / "JPEG · PNG · WebP · HEIC (read only)").

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/ui/fileCard.js` (new) | `createFileCard(...)` / `createErrorCard(...)` → `Card {element, result, report, destroy}`; `extensionMismatch`, `TYPE_NAMES` (moved from fileList.js) |
| `web/src/ui/riskBadge.js` (new) | `renderRiskBadge(doc, report, error)`, `renderLevelChip(doc, level)` |
| `web/src/ui/findingsList.js` (new) | `renderFindings({doc, report, result, urls})`, `NO_FINDINGS_TEXT` |
| `web/src/ui/thumbnailPreview.js` (new) | `createThumbnailPreview({doc, data, urls})`, `isJpeg`, `THUMBNAIL_CAPTION` |
| `web/src/ui/metadataTable.js` (new) | `createMetadataTable({doc, report, categories, containers})` → `{button, panel, count}`, `SEARCH_THRESHOLD = 20` |
| `web/src/ui/fieldNames.js` (new) | `FRIENDLY_NAMES` (80 keys), `friendlyName(key)`, `splitKey(key)` |
| `web/src/ui/map.js` (new) | `createMapControl({doc, gps, load, clipboard})` → `{button, panel, destroy}`, `loadLeaflet()`, `coordinateText()`, `resetMapConsent()`, `MAP_NOTICE`, `TILE_URL`, `MAP_ZOOM` |
| `web/src/ui/summaryBar.js` (new) | `createSummaryBar({onClearAll})` → `{element, update(cards)}`, `summarize(entries)`, `summaryText(s)` |
| `web/src/ui/fileList.js` (rewritten) | `createFileList({onChange})` → `{element, add, remove, clear, cards}`; removing always calls `card.destroy()` |
| `web/src/ui/dom.js` (new) | `el`, `button`, `uniqueId`, `linkDisclosure`, `createUrlTracker` |
| `web/src/ui/dropzone.js` | New text/markup only (same behaviour) |
| `web/src/main.js` | Top bar, hero, summary bar + file list wiring, 4 CSS imports |
| `web/src/styles/{variables,base,components,layout}.css` (new) | Split + redesigned styles; `main.css` deleted |
| `web/src/core/reader.js` | `thumbnailData: Uint8Array \| null` (copy, ≤ `MAX_THUMBNAIL_DATA_BYTES` = 256 KB) |
| `web/src/core/format.js` | `UNITS`, `withUnit(key, display)`, `toDms(value, 'lat'\|'lon')` |
| `web/src/core/risk.js` | anyField evidence goes through `withUnit` |
| `shared/RULES.md` | New "Units" paragraph + table for the evidence |
| `docs/PROJECT_PLAN.md` | Note: don't use `no-referrer`; Step 09 CSP needs `img-src 'self' blob: https://tile.openstreetmap.org` |
| `web/tests/fileCard.test.js`, `map.test.js`, `metadataTable.test.js`, `reader.thumbnail.test.js`, `uiHelpers.js` (new) | UI and thumbnail tests (jsdom) |
| `web/tests/fileList.test.js` (rewritten), `format.test.js`, `reader.test.js`, `risk.test.js` | Updated/added tests |
| `docs/screenshots/step05-desktop.png`, `step05-mobile.png` | Screenshots |
| `docs/steps/STEP_05_results_ui.md` | The step file |

## 4. Acceptance criteria
- [x] **All web tests and CLI tests pass; lint and build are clean.** Web 401/401, CLI 117/117, ESLint 0 problems, Prettier clean, `vite build` OK, ruff clean.
- [x] **The build output shows Leaflet in a separate chunk, not in the main JS.** `dist/assets/leaflet-src-*.js` (148 KB) and `leaflet-*.css` (15 KB) are separate. The main `index-*.js` (122 KB) contains no Leaflet code markers (`leaflet-container`, `_leaflet_id`). It only references the chunk through `import('./leaflet-src-….js')`.
- [x] **In the browser** (dev server, Chromium in-app browser):
  - `gps_full.jpg` → CRITICAL 100/100, 8 findings (first expanded), [View] shows the thumbnail with the red "UNCROPPED" label and the caption.
  - The map loads only after the notice + "Load map". The marker sits on the Eiffel Tower (48.8584, 2.2945, zoom 16), with attribution "Leaflet | © OpenStreetMap contributors", coordinates `48.8584, 2.2945` / `48° 51′ 30.24″ N, 2° 17′ 40.2″ E`.
  - The table shows friendly names (e.g. "Camera serial number" over `SerialNumber`), units (`35 m`) and search ("serial" → only the Device group, 2 rows).
- [x] **Network: zero requests before "Load map"; after it, only `tile.openstreetmap.org`.**
  - Before Load map (cards loaded, thumbnail opened): 0 requests to any host other than the local dev server, and no Leaflet files.
  - After Load map: the only external host is `tile.openstreetmap.org` (10 tiles), each `<img>` with `referrerPolicy = strict-origin-when-cross-origin`. Leaflet JS/CSS came from the local server.
  - *Note:* to load fixtures, my test script fetched them from the local dev server (`/@fs/…`) and fired a real `drop` event. Those same-origin fetches come from the test harness, not from the app.
- [x] **Looks good at 375px and 1280px; two screenshots saved.**
  - 375px: page width stays 375 (no sideways scroll), badge under the title, buttons full width, table scrolls inside its box (295px box, 352px content).
  - Saved `docs/screenshots/step05-mobile.png` (375×812) and `step05-desktop.png`. The desktop one was taken at a 1280×900 viewport, but the browser tool returns it scaled to 800×562.
- [x] **Keyboard only.** Checked with real Tab/Enter key presses in the browser:
  - Tab moves through the finding toggles to "Show on map"; Enter opens the notice and moves focus to "Load map"; Enter loads the map
  - Enter on "All N fields" opens the table; the search box is reachable by Tab
  - Enter on Remove removes the card; Enter on "Clear all" clears everything (0 cards, 0 maps, summary hidden)
  - Findings toggles and [View] are buttons (tested by click in jsdom)
- [x] **`docs/PROGRESS.md` updated, `docs/reports/STEP_05_REPORT.md` written.**

## 5. Test results
- Web tests: **401 passed / 0 failed** (`npm test`, 14 files; was 334)
- CLI tests: **117 passed / 0 failed** (`pytest cli`)
- Lint: clean (ESLint, Prettier, ruff check + format)
- Build: OK

```
 Test Files  14 passed (14)
      Tests  401 passed (401)
dist/assets/index-CWMj4YcB.css        11.00 kB │ gzip:  3.20 kB
dist/assets/leaflet-vh-t_kPv.css      15.09 kB │ gzip:  6.36 kB
dist/assets/index-DZpvygLG.js        121.95 kB │ gzip: 44.23 kB
dist/assets/leaflet-src-BtDrHfDS.js  148.47 kB │ gzip: 43.23 kB
117 passed in 3.17s
```

New tests cover:
- badge text/score and "Not an image"/"Unreadable"
- findings: first expanded, toggling, `aria-expanded`/`aria-controls`
- thumbnail: `gps_full.jpg` → `<img>` from a `image/jpeg` blob; non-JPEG bytes → no `<img>`
- `thumbnailData` (copy, ≤ 256 KB; a mocked 256 KB + 1 thumbnail is counted but not kept)
- table: friendly names, unknown-key splitting, technical collapsed and last, search by name/key/value, empty groups hidden, "No fields match"
- `withUnit` and `toDms`, `gps-extra` evidence `35 m +2 more`
- map:
  - the loader is called only after "Load map"; Cancel loads nothing
  - tile URL, `maxZoom`, attribution, referrer policy, divIcon SVG marker
  - coordinates and copy (including the no-clipboard fallback); consent remembered
  - `destroy` → `map.remove()`; a failed load shows a message
- no map button without GPS
- Remove and Clear all call `URL.revokeObjectURL` for every created URL and `map.remove()`
- summary counts for 3 fixtures; XSS test kept (now also opens the table)

## 6. Deviations from the plan
- **Map loader injected instead of mocking the module.** The step says "mock the dynamic import". `createMapControl` takes a `load` function (default `loadLeaflet()`, which does the two dynamic imports), and the tests pass a spy. Same check, without depending on Vitest's dynamic-import mocking.
- **"Unreadable" badge.** The step only describes "Not an image". A file that *is* an image but completely broken (`error: 'corrupt'`) gets a grey "Unreadable" badge instead, which is more honest.
- **Summary counts:**
  - "reveal a location" = any finding in the `location` category (GPS, extra GPS, IPTC place)
  - "hidden data" = `embedded-thumbnail` or `hidden-trailer`
  - Non-image cards count towards "N photos" (the step doesn't say); e.g. 3 photos + a `.txt` shows "4 photos"
- **More files than listed:** `ui/dom.js` (shared helpers) and `tests/uiHelpers.js`. `extensionMismatch` moved from `fileList.js` to `fileCard.js`.
- **The hidden thumbnail is shown at 240px wide** (it's 80×60 in the fixture), so the "UNCROPPED" label is readable.
- **`withUnit` covers a few more keys** than the step's three: `GPSHPositioningError`, `SubjectDistance` (m); `GPSDestBearing`, `GPSTrack` (°); `FocalLengthIn35mmFormat` (mm); `ExposureTime` (s). It only adds a unit to bare numbers. `GPSSpeed` is left out because its unit depends on `GPSSpeedRef`.
- **PROJECT_PLAN referrer note:** the plan never mentioned `no-referrer`, so there was nothing to remove. I added a short paragraph after the architecture diagram saying not to use it, plus the CSP `img-src` that Step 09 will need. That also corrects the Step 03 report, which said `connect-src`: tiles are images, so it's `img-src`.

## 7. Important decisions and details for the next step
- **Card interface** (for Step 07's Clean button): `createFileCard({name, size, result, report, categories, file, onRemove, loadLeaflet, urlApi, doc})` returns `{element, result, report, destroy()}`.
  - The action row is `.card-actions`, the panels go in `.card-panels`
  - The Clean button should be **prepended** to `.card-actions` (a comment marks the spot)
  - `destroy()` runs every cleanup (object URLs via `createUrlTracker`, map). Anything new that creates object URLs (e.g. a cleaned-file download) should use the card's tracker or add its own cleanup.
- **List:** `createFileList({onChange})`; `main.js` wires `onChange` → `summary.update(cards)`. `onRemove` → `list.remove(card)`.
- **Reader:** `MetadataResult` now also has `thumbnailData: Uint8Array | null`. It's a copy, and only kept if the thumbnail is ≤ 256 KB (`MAX_THUMBNAIL_DATA_BYTES` exported from `reader.js`). `thumbnailBytes` and `hasThumbnail` are unchanged.
- **Units:** `withUnit(key, display)` / `UNITS` in `core/format.js`. The Python CLI must append the same units to evidence (table in `shared/RULES.md`).
- **Map privacy:** consent is a module variable in `map.js` (page session only, not stored). Tiles use `referrerPolicy: 'strict-origin-when-cross-origin'`. Don't add a `no-referrer` meta/header in Step 09; the CSP needs `img-src 'self' blob: https://tile.openstreetmap.org`, and Leaflet's CSS/JS are local chunks.
- **CSS:**
  - Level colours come from `.level-<x>`, which sets `--chip-fg` / `--chip-bg`; card border, badge and chip use them
  - Severity colours use `--sev`
  - Phone overrides live in `layout.css`, which is imported **last** on purpose
  - `.results` uses `grid-template-columns: minmax(0, 1fr)` so wide tables can't stretch the cards
- **Dark mode:** variables exist for `prefers-color-scheme: dark`. No toggle yet (Step 09).
- **Leaflet attribution prefix:** Leaflet 1.9 adds its own "Leaflet" link (with a small inline flag SVG, no request) before "© OpenStreetMap contributors". It was left as is.

## 8. Known issues / TODO
- **Tab order:** the panels (map, table) come after the action row in the page, so after opening "All N fields", Tab goes to Remove (and the map controls, if open) before the search box. Everything is reachable, just not in the most natural order. Could be improved in Step 09 (e.g. move focus into the opened panel).
- After "Clear all", focus falls back to the page body. Step 09 could move it to the drop zone.
- Only tested in the Chromium-based in-app browser (desktop app). Not checked yet in Firefox/Safari or on a real phone. HEIC preview fallback was tested only by firing an `error` event in jsdom, not with a real HEIC file.
- The production build of the map (dynamic chunk under `/metascrub/`) was checked by the build output, not by loading `vite preview` in a browser. The dev-server run worked end to end.
- The summary bar's `aria-live` text sits inside the bar, which is hidden for fewer than 2 files, so the very first "2 photos" update may not be announced by every screen reader.
- The desktop screenshot is 800×562 (the browser tool scales captures down), not a full 1280px image.
- The user should still try a real phone photo (the START file asks for this).

## 9. Current project tree
(excluding `node_modules`, `.venv`, `dist`, `.git`, caches, `fixtures/images/*`, the git-ignored `docs/security-notes/`; `web/src/*` folders shown one level deeper)
```
.editorconfig  .gitattributes  .gitignore  CLAUDE.md  LICENSE  README.md  ruff.toml
.github/workflows/ci.yml
cli/  README.md  pyproject.toml  metascrub_cli/{__init__,main}.py  tests/{test_fixtures,test_smoke}.py
docs/
  PROGRESS.md  PROJECT_PLAN.md
  reports/  REPORT_TEMPLATE.md  STEP_01..05_REPORT.md
  screenshots/  step05-desktop.png  step05-mobile.png
  steps/  STEP_01_setup.md … STEP_05_results_ui.md
fixtures/  README.md  expected.json  generate_fixtures.py  images/ (20 files)
shared/  RULES.md  rules.json  rules.schema.json
web/
  .prettierignore  .prettierrc.json  eslint.config.js  index.html  package.json  package-lock.json  vite.config.js
  public/favicon.svg
  src/main.js
  src/core/   fieldKeys.js filetype.js format.js reader.js risk.js scan.js tiff.js
  src/ui/     dom.js dropzone.js fieldNames.js fileCard.js fileList.js findingsList.js
              map.js metadataTable.js riskBadge.js summaryBar.js thumbnailPreview.js
  src/styles/ base.css components.css layout.css variables.css
  tests/      fileCard fileList filetype format map metadataTable reader reader.thumbnail
              risk rules scan scan.fuzz smoke tiff (.test.js), fixtures.js, uiHelpers.js
```

## 10. Versions
- Node v26.14.0, npm 11.21.3
- vite 8.4.1, vitest 5.1.2, jsdom 31.0.1, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2
- Python 3.12.10, Pillow 13.0.0, piexif 1.1.3, typer 0.29.3, rich 15.0.0, pytest 9.2.0, ruff 0.17.6

## 11. Suggested commit message
`feat: results ui with badges, findings, hidden thumbnail preview, opt-in map and summary`
