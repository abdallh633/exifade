# MetaScrub — Progress

One short section per finished step. Details are in `docs/reports/STEP_XX_REPORT.md`.

## Step 01 — Setup ✅ (2026-12-07)
- Vite + vanilla JS app in `web/` showing "Hello MetaScrub", with `base: '/metascrub/'` for GitHub Pages.
- Installed `exifr`, `leaflet`, `jszip`; dev tools `vitest`, `jsdom`, ESLint (flat config) + Prettier.
- Empty folders ready: `web/src/core/`, `web/src/core/strip/`, `web/src/ui/`, `web/src/styles/`, `web/tests/`.
- `shared/rules.json` (`{ "version": 1, "rules": [] }`), imported by a web test and a CLI test.
- Python CLI skeleton in `cli/` (`metascrub version`), with ruff and pytest.
- GitHub Actions CI (`.github/workflows/ci.yml`) with `web` and `cli` jobs.
- Tests: web 2/2, CLI 2/2. Lint clean, build OK.
- CI: the first GitHub Actions run (commit `e000f57`) was green for both jobs. (The Step 01 report was written before the push, so it says CI hadn't run yet.)

## Step 02 — Test fixtures ✅ (2026-12-07)
- `fixtures/generate_fixtures.py` builds 20 deterministic test files with fake metadata (Eiffel Tower GPS) in `fixtures/images/` (123 KB total).
- Covers EXIF + GPS + serials + "UNCROPPED" thumbnail, orientation 6, XMP, IPTC, COM, ICC, PNG text/tIME/eXIf, WebP EXIF/XMP, trailers after EOI/IEND, and broken files (truncated, garbage, bad length, PNG named .jpg, text file).
- `fixtures/expected.json` (answer key) is written by the script; `fixtures/README.md` explains every file.
- `cli/tests/test_fixtures.py` checks the committed files against the answer key with Pillow/piexif.
- Ruff config moved to a repo-root `ruff.toml` shared by `cli/` and `fixtures/`; CI now also runs `ruff check`/`ruff format --check` on both.
- Tests: CLI 117/117 (2 smoke + 115 fixture), web 2/2. Lint clean, build OK. Two generator runs are byte-identical.

## Step 03 — Metadata reader ✅ (2026-12-07)
- `web/src/core/`: `filetype.js` (magic bytes), `scan.js` (JPEG/PNG/WebP container walker with trailer detection), `fieldKeys.js` (exifr → canonical names), `format.js` (display values), `tiff.js` (EXIF structure guard), `reader.js` (`readMetadata` → normalized `MetadataResult`).
- Reader uses exifr with raw values (no time-zone shift), falls back to the raw EXIF/XMP blocks for WebP, reads JPEG COM and PNG tEXt/iTXt/zTXt/tIME itself, and never throws.
- Basic page: drop zone (`<button>`, drag & drop, picker, paste), 50 MB limit, one card per file with type mismatch, damage/trailer warnings, GPS, thumbnail and grouped fields.
- Tests: web 247/247 (incl. 500-round fuzz, slowest round 6.5 ms), CLI 117/117. Lint and build clean.
- Checked in the browser: all required cards shown, **0 network requests** when dropping or pasting files.
- CI actions updated to `checkout@v7`, `setup-node@v7`, `setup-python@v7` (Node 24).

## Step 04 — Privacy risk engine ✅ (2026-12-07)
- `shared/rules.json` now has 12 rules, score levels, technical sources/keys and 7 display categories; `shared/rules.schema.json` (JSON Schema 2020-12) and `shared/RULES.md` (the exact algorithm, for the Python port).
- `web/src/core/risk.js`: `assessRisk(result, rules)` → score, level, sorted findings with evidence, counts, and every field grouped by category.
- Cards now start with a coloured "LEVEL · score/100" badge and the findings; fields are grouped by category, technical ones collapsed.
- Tests: web 334/334 (the step's fixture table passes as written), CLI 117/117. `ajv` added as a dev dependency for the schema test.
- Browser: `gps_full.jpg` → CRITICAL · 100/100 with 8 findings, `clean.jpg` → no hidden data, `png_trailer.png` → hidden-data finding.
- Side task: private write-up of the exifr large-count issue in `docs/security-notes/`. Kept on the local PC only: git-ignored, not in the repo, not posted anywhere.

## Step 05 — Results UI ✅ (2026-12-07)
- UI split into small modules in `web/src/ui/`: `fileCard`, `riskBadge`, `findingsList`, `metadataTable`, `fieldNames`, `thumbnailPreview`, `map`, `summaryBar`, `fileList`, plus a tiny `dom.js` helper.
- Cards: photo preview (object URL, icon fallback), big level + score badge (grey "Not an image"), expandable findings (first open), **[View] hidden thumbnail** (shows "UNCROPPED" for `gps_full.jpg`), "All N fields" table with friendly names, units and search, Remove.
- Opt-in map: notice → "Load map" → Leaflet loaded as a **separate chunk**, OSM tiles with attribution and origin-only Referer, SVG pin, decimal + DMS coordinates, copy button.
- Summary bar for 2+ files, highest level, "Clear all" (revokes URLs, destroys maps).
- Core: `readMetadata` now returns `thumbnailData` (≤ 256 KB); `format.js` has `withUnit` (also used in risk evidence: `35 m +2 more`, documented in `shared/RULES.md`) and `toDms`.
- CSS split into `variables/base/components/layout.css`; responsive at 375px, visible focus, reduced motion.
- Tests: web 401/401, CLI 117/117. Lint, Prettier, build clean. Browser: 0 requests before "Load map", then only `tile.openstreetmap.org`. Screenshots in `docs/screenshots/`.
