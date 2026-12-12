# Exifade — Progress

> Called **MetaScrub** until Step 11; earlier sections keep the old name and paths.

One short section per finished step. Details are in `docs/build-log/reports/STEP_XX_REPORT.md`.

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

## Step 06 — Stripping engine ✅ (2026-12-08)
- `web/src/core/walk.js`: one bounds-checked, loop-capped walker per format (JPEG segments/entropy/RST/trailer, PNG chunks, WebP RIFF chunks), now shared by `scan.js` and the strippers. All old tests passed unchanged after the refactor.
- `web/src/core/strip/`: lossless `jpeg.js`, `png.js`, `webp.js` (keep/drop tables in `docs/FORMAT_NOTES.md`), `orientation.js` (minimal 26-byte TIFF / 36-byte APP1 with only Orientation 2–8), `index.js` (`stripMetadata`, never throws, optional injected re-encoder), `canvas.js` (re-encode fallback with injectable browser APIs), plus `crc32.js` and `verify.js` (`verifyClean` re-reads with the normal reader + risk rules).
- Every valid fixture strips to `clean: true`, score 0, identical image data, idempotent; `clean.*` come out byte-identical. Trailers (19 bytes) removed. WebP VP8X flags and RIFF size fixed.
- `npm run export-stripped` writes `fixtures/stripped/` (committed); `cli/tests/test_stripped_pixels.py` proves with Pillow that no pixel changed. CI re-exports and fails on any diff.
- Tests: web 525/525 (incl. 3×500-round strip fuzz, 20 MB JPEG perf), CLI 151/151. Lint, Prettier, ruff, build clean. No UI changes.

## Step 07 — Clean, download, batch ZIP & Web Worker ✅ (2026-12-08)
- Reading, cleaning and verifying now run in a **module Web Worker** (`core/worker.js` + `core/engine.js`), with buffers transferred both ways. `ui/workerClient.js` runs one call at a time, matches replies by id, and falls back to the main thread if the worker can't start. If the worker has no OffscreenCanvas, re-encoding happens on the page with a normal `<canvas>`.
- Cards: **🧹 Clean** → spinner → result panel. It shows "✅ Verified clean" (only when `verifyClean` agrees) or "⚠️ Some data could not be removed", plus what was removed and kept, the size change, the method, the before → after risk and **⬇ Download** (`holiday_clean.jpg`). When cleaning fails it shows a friendly message and "Try again".
- **Cleaning options** (keep rotation / colour profile) are saved in localStorage. A cleaned card shows "Options changed: Clean again" when the options change.
- Summary bar: **Clean all** (one by one, progress, Cancel, limits of 100 files / 500 MB) and **Download all (ZIP)**. JSZip is lazy-loaded with STORE compression, unique names and a fixed 2000-01-01 date. Only verified files go in.
- Core: `filename.js` (safe names, reserved names, 120 chars), `batch.js`, `zip.js`. `StripResult` now has `mimeType` and `verifyClean` has `level`.
- Fixed a Step 06 bug found in the real browser: the canvas re-encoder called an unbound `createImageBitmap` ("Illegal invocation").
- Focus fixes: "Clear all" → drop zone; opening the fields table, the map or a clean result moves focus into it.
- Tests: web 617/617, CLI 151/151. Lint, Prettier, ruff and the build are clean. All 7 manual checks were done in dev **and** in the production preview.

## Step 08 — Python CLI + damaged-JPEG salvage ✅ (2026-12-08)
- **Web salvage:** a JPEG that breaks only after SOS (`truncated.jpg`) is now cleaned losslessly. The header metadata is removed, the cut-off scan data is copied unchanged and `FF D9` is added. The method is `lossless-partial` and the card shows "Lossless (file was damaged) ⚠️". Damage before SOS stays `malformed`. `fixtures/stripped/truncated.jpg` was added.
- **CLI** (`cli/metascrub_cli/`): a Python port of the web core: walkers, scanner, TIFF guard, reader (Pillow for EXIF, own IPTC, defusedxml XMP, PNG text with a 100 KB inflate cap), risk engine, lossless strippers (with salvage) and verify. Plus the `scan` / `clean` / `version` commands with rich output, `--json`, exit codes 0/1/2, the 200 MB limit and the never-overwrite rules.
- **Parity:**
  - `npm run export-risk` → `fixtures/expected_risk.json`; the Python result is identical for all 20 fixtures (score, level, finding ids, evidence, counts, field keys).
  - The Python strip output is byte-identical to `fixtures/stripped/` (17 files).
  - Field names come from exifr's tables (`npm run export-tag-names` → `cli/metascrub_cli/data/tag_names.json`).
  - The rules are copied into the package by `cli/scripts/sync_rules.py`.
  - CI checks all of these for staleness.
- Tests: web 622/622, CLI 372/372. Lint, Prettier, ruff and the build are clean. Installed into a fresh venv outside the repo, it works with the packaged rules.

## Step 09 — Polish, accessibility & security hardening ✅ (2026-12-08)
- **Parity fixes:**
  - The web now inflates PNG `zTXt` / compressed `iTXt` (DecompressionStream, 100 KB cap, `core/inflate.js`). New fixture: `ztxt.png`.
  - XMP editing history shows as `saved with FakeEditor 2.0 (2024-05-01)` on both web and CLI (documented in `shared/RULES.md`).
  - The CLI README pre-commit example uses `types_or`.
- **Design:**
  - Own shield logo (favicon + top bar) and an `apple-touch-icon`.
  - A sticky slim top bar and a dark-mode toggle (Auto → Light → Dark). The theme is set before the first paint by the external `public/theme-init.js`.
  - "No photo handy? Try a sample" (`public/sample.jpg` = `gps_full.jpg`).
  - An empty-state strip, smooth scroll to results, and fade/pop animations only without reduced motion.
  - A print stylesheet.
  - Static sections: How it works (JPEG diagram), Why it matters, Your privacy, FAQ, and a footer with the version (Vite `define`).
- **Accessibility:**
  - The summary live region exists from page load.
  - A skip link, `aria-hidden` on all decorative emoji, and a single `h1`.
  - The clean button's name now starts with its visible text.
  - Light accent `#0969da` and grey level `#57606a` for ≥ 4.5:1 contrast.
  - axe finds 0 serious/critical issues in the empty, results, cleaned and dark states.
- **Security:**
  - A strict CSP meta tag in the production build (`web/csp.config.js`). **Nothing loosened**: 0 violations incl. Leaflet.
  - Trusted Types was tried and left out (it blocks `new Worker(url)` and Leaflet's own `innerHTML`).
  - ESLint bans `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`DOMParser`/eval in `src/`.
  - `npm audit --omit=dev` and `pip-audit` are clean and both run in CI. Added `.github/dependabot.yml`.
- **E2E:**
  - Playwright (Chromium) with 8 tests in `web/e2e/` against the production build.
  - Every test fails on a CSP violation, a console error or a foreign request.
  - Tests prove no request bodies and no other origins; OSM tiles are answered locally.
  - A new CI `e2e` job uploads the report on failure.
- **Lighthouse 12.8.2** (production preview): desktop and mobile both 100/100/100/100. Meta description, Open Graph tags (1200×630 `og-image.png`) and `robots.txt` added.
- **Screenshots:** 9 screenshots in `docs/screenshots/` (`npm run screenshots`).
- Tests: web 656/656, e2e 8/8 (32/32 with `--repeat-each=4`), CLI 392/392. Lint, Prettier, ruff and the build are clean; parity and export checks unchanged.

## Step 10 — Launch: GitHub Pages, docs & v1.0.0 ✅ (2026-12-09)
- **Deploy:** the CI workflow got two jobs and a manual trigger.
  - `deploy` needs web, cli and e2e, runs on main only, and has job-level `pages`/`id-token` permissions. It uses configure-pages@v6, upload-pages-artifact@v5 and deploy-pages@v5.
  - `smoke` runs `npm run e2e:live` (`web/e2e/live.spec.js`) against the deployed URL. It retries until the new version is served.
  - The `workflow_dispatch` trigger lets you redeploy by hand. GitHub Pages is switched on (source: GitHub Actions).
- **Version 1.0.0** for the web app (footer) and the CLI. A test keeps the three version strings in step. Added `CHANGELOG.md` and `docs/RELEASE_NOTES_v1.0.0.md`.
- **Docs:** new README, `docs/ARCHITECTURE.md`, `SECURITY.md` (threat model, hardening, meta-CSP limits, private reporting), `CONTRIBUTING.md` and the bug-report template. Both Mermaid diagrams render.
- **Build log:** `docs/steps/` and `docs/reports/` moved to `docs/build-log/` with `git mv`, plus a README. Paths updated.
- **Git-ignored:** `.claude/` and `private/`. The `private/` folder holds the LinkedIn post, CV lines and interview prep.
- **Fix:** raw NUL bytes in a `reader.js` comment (from Step 09) made git treat the file as binary.
- **pipx install from GitHub:** tested in an isolated pipx; it installs and `metascrub scan` works.
- Tests: web 656/656, e2e 8/8, live smoke 1/1 (local build), CLI 393/393. Lint, Prettier, ruff, `npm audit` and `pip-audit` are clean. The build has the CSP and `v1.0.0`.

## Step 11 — Cloudflare Pages, security headers, SEO basics, new name ✅ (2026-12-09)
- **New name: Exifade.** `metascrub.pages.dev` belonged to an unrelated site (also called MetaScrub). By your choice, renamed everywhere: site, docs, CLI (`exifade`, package `exifade_cli`, `exifade-cli`), npm package, storage keys, and the GitHub repo (`abdallh633/exifade`). The drawn text in the committed fixture images stays as it is.
- **Hosting:** Cloudflare Pages project `exifade` (classic Pages, created with `--force`), live at <https://exifade.pages.dev/>. Vite `base` is now `/`.
- **One URL source:** `web/site.config.js` (`SITE_URL`, `BASE_PATH`, `PROJECT_NAME`, `OLD_URL`, `PAGES`).
- **Headers:** `headersPlugin()` writes `dist/_headers` from `web/csp.config.js`. It adds the CSP with `frame-ancestors 'none'`, nosniff, XFO DENY, Referrer-Policy, Permissions-Policy, COOP, CORP and `NEL: {"max_age":0}` (which turns off Cloudflare's error reporting to another host), plus an immutable cache for `/assets/*`. It enforces Cloudflare's limits. The meta CSP is kept.
- **SEO:** `seoPlugin()` (`web/seo.config.js`) injects the canonical, OG and Twitter tags and a JSON-LD `WebApplication`, sets a search-friendly title and description, and writes `robots.txt` and `sitemap.xml`.
- **CI:** `deploy` is now a Cloudflare direct upload (pinned `wrangler@4.172.1`). It checks that the secrets exist, and `environment: production`. `smoke` also checks the live headers. `redirect` publishes `redirect-site/` to this repo's GitHub Pages.
- **Old link:** a new tiny repo `abdallh633/metascrub` serves the same redirect pages, so `abdallh633.github.io/metascrub/` (and deep links) go to the new site.
- **Version 1.1.0.**
- Tests: web 671/671, e2e 8/8, live smoke 2/2 on the real site, CLI 393/393. Lint, Prettier and ruff are clean. Live map: 8 real OSM tiles, 0 console errors.

## Step 12 — Professional redesign, file anatomy view, guides ✅ (2026-12-09)
- **Design spec first:** `docs/design/DESIGN.md` has the critique of v1.1.0, the spec (type scale, colour tokens, space, icons, voice, logo, components) and before/after screenshots (`docs/design/before/`, `after/`).
- **New look:** tokens in `tokens.css`; Inter + JetBrains Mono self-hosted (88 KB woff2 in all); Lucide icons only (`src/ui/icons.js`, `layout.config.js`), no emoji (a test scans the pages and the UI strings); new logo, favicon, Apple touch icon and OG image (wordmark + headline + anatomy bars).
- **File anatomy view:** `core/anatomy.js` (`buildAnatomy`, `blockSeverities`, `segmentWidths`) and `ui/anatomyBar.js`. On every result card, before/after in the cleaning result, and in "How it works" and two guides. Worker protocol version 2 (`core/protocol.js`) carries it.
- **Pages:** multi-page Vite build. `layout.config.js` adds the top bar, footer, breadcrumbs, related guides and the call to action at build time; `seo.config.js` writes per-page meta and JSON-LD. 4 guides + guide index + a real 404 page (`appType: 'mpa'`), all in the sitemap.
- **Version 1.2.0.**
- Tests: web 714/714, e2e 29/29 (new: guides, 404, anatomy, axe in light and dark, no sideways scrolling), CLI 393/393. Lint, Prettier and ruff clean. Lighthouse (PageSpeed, live): 100/100/100/100 on mobile and desktop. Deployed in CI run 48912719751; live smoke test passed.

