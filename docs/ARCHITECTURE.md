# Architecture

MetaScrub is a static website (no backend) plus a Python CLI that ports the same engine.
This page explains how the parts fit together and why they are built this way.

## Module map

### Web core: `web/src/core/` (pure functions, no DOM)

| Module | Job |
|--------|-----|
| `filetype.js` | Detects the format from magic bytes (JPEG, PNG, WebP, HEIC, AVIF, GIF, TIFF) |
| `walk.js` | One bounds-checked, loop-capped walker per format (JPEG segments and entropy data, PNG chunks, WebP RIFF chunks). Shared by the scanner and the strippers |
| `scan.js` | Lists the metadata blocks (containers), the trailer and damage, using the walkers |
| `tiff.js` | `sanitizeTiff`: neutralises EXIF entries whose value count can't fit in the block, before `exifr` parses them |
| `inflate.js` | Capped zlib inflate (100 KB) for compressed PNG text |
| `reader.js` | `readMetadata`: exifr (EXIF, GPS, XMP, IPTC, thumbnail) plus our own JFIF, COM, PNG text and trailer handling → `MetadataResult` |
| `fieldKeys.js`, `format.js` | Canonical field names; display text (dates, units, XMP events) |
| `risk.js` | `assessRisk(result, rules)` → `RiskReport` (score, level, findings, groups) |
| `strip/` | `jpeg.js`, `png.js`, `webp.js` lossless strippers, `orientation.js` (minimal EXIF), `index.js` (`stripMetadata`, never throws), `canvas.js` (re-encode fallback) |
| `verify.js` | `verifyClean`: re-reads the output with the same reader and rules |
| `engine.js`, `worker.js` | The Web Worker's request handler and entry point |
| `batch.js`, `zip.js`, `filename.js`, `crc32.js` | Clean-all limits, ZIP (JSZip, STORE, unique names), safe file names, CRC-32 |

### Web UI: `web/src/ui/` (DOM only, calls core through the worker)

`main.js` mounts into the static page in `index.html`. The UI modules are `dropzone`,
`sample` (sample button, empty state), `fileCard` (one card per photo), `findingsList`,
`metadataTable`, `thumbnailPreview`, `map` (Leaflet, opt-in), `cleanPanel`, `options`,
`summaryBar`, `batchBar`, `fileList`, `theme`, `workerClient` and `dom` (safe element
helpers: text only goes in through `textContent`).

### CLI: `cli/metascrub_cli/`

A Python port of the core: `filetype`, `walk`, `scan`, `tiffguard`, `reader` (Pillow for
EXIF, own IPTC, `defusedxml` for XMP, PNG text with the same 100 KB cap), `format`, `units`,
`rules`, `risk`, `strip/` (with the same salvage of damaged JPEGs), `verify`, `filename`,
`report` (rich output) and `main` (typer commands).

## Data flow

```mermaid
flowchart LR
    U["File (drop, paste, picker, sample)"] -->|ArrayBuffer, transferred| W
    subgraph W["Web Worker"]
        direction TB
        A["analyze: readMetadata → assessRisk"]
        C["clean: stripMetadata → verifyClean"]
    end
    W -->|result + report| Card["Card: badge, findings, fields, map"]
    Card -->|Clean| C
    C -->|cleaned bytes, transferred| DL["Download / ZIP (object URL)"]
```

Nothing in this flow touches the network. The only outside request the page can make is
for OpenStreetMap tiles, after the visitor clicks "Load map".

## Worker protocol

`ui/workerClient.js` (page) and `core/engine.js` (worker) talk with `postMessage`. Each request
carries an `id`, and replies are matched by `id`.

| Request | Reply |
|---------|-------|
| `{ id, op: 'ping' }` | `{ id, ok, canReencode }` (startup check, with a timeout) |
| `{ id, op: 'analyze', buffer }` | `{ id, ok, result, report }` |
| `{ id, op: 'clean', buffer, options }` | `{ id, ok, strip, verify }` plus, if the worker has no `OffscreenCanvas` and the file needs redrawing, `needsReencode` and the original `buffer` |
| anything else / an exception | `{ id, ok: false, error }` |

- Buffers are **transferred** (not copied) in both directions.
- Calls run one at a time.
- If the worker can't start or crashes, the client falls back to running the engine on the
  page.
- If the worker can't draw, the page redraws with a normal `<canvas>` and then verifies.

## Shared rules and parity

- `shared/rules.json` (with `rules.schema.json` and the algorithm in `shared/RULES.md`) is the
  only place where risk rules live. The web imports it. The CLI ships an exact copy made by
  `cli/scripts/sync_rules.py`, and CI fails if the copy is stale (`--check`).
- **Parity mechanism:**

  ```text
  web engine ──npm run export-risk──────► fixtures/expected_risk.json ─┐
             ──npm run export-stripped──► fixtures/stripped/*          ├─► committed
             ──npm run export-tag-names─► cli/.../data/tag_names.json ─┘
  CI: re-run the three exports → git diff --exit-code (stale = fail)
  CLI tests: Python results == expected_risk.json, Python strip output == stripped/* (bytes)
  ```

  So the web engine is the reference, its outputs are committed, CI proves they are current,
  and the CLI tests prove the Python port matches them exactly.

## Test layers

| Layer | Where | What it proves |
|-------|-------|----------------|
| Unit | `web/tests/*.test.js` (Vitest), `cli/tests/` (pytest) | Each module, every fixture's expected fields and risk |
| Fuzz | `scan.fuzz`, `strip.fuzz` (500 mutation rounds each) | Broken input never crashes, hangs or produces unverified output |
| Parity | `cli/tests/test_parity.py`, `test_strip_parity.py` | CLI risk results and cleaned bytes equal the web's |
| Pixel | `cli/tests/test_stripped_pixels.py` | Pillow decodes original and cleaned: identical pixels |
| E2E | `web/e2e/app.spec.js` (Playwright, production build) | Real flows, axe accessibility, and no CSP violations, console errors, foreign requests or request bodies |
| Live smoke | `web/e2e/live.spec.js` (`smoke` CI job) | The deployed site has the CSP and sample → clean → verified works |

CI (`.github/workflows/ci.yml`): `web` and `cli` → `e2e` → `deploy` (main only) → `smoke`.

## Key design decisions

- **No backend.** Photos are personal data. If they never leave the device, there is nothing
  to leak, store, secure or delete, and nothing to trust. The site is static files on GitHub
  Pages, and the CSP makes the browser enforce this.
- **Lossless first.** Redrawing a photo loses quality and changes every pixel. Cutting out
  metadata blocks keeps the image data byte for byte. Re-encoding is only a labelled fallback.
- **Allowlist for PNG.** PNG lets anyone define new ancillary chunks, so the stripper keeps a
  known list (picture, colour, transparency, animation) and drops everything else. A
  denylist would let unknown private chunks through.
- **APP14 "Adobe" kept.** It only says how to read the colour channels (RGB, YCbCr, YCCK).
  Without it, CMYK JPEGs decode with wrong colours. It holds no personal data.
- **Orientation-only EXIF.** Dropping EXIF would show rotated photos sideways. So a fresh
  36-byte EXIF block with just the Orientation tag is written (if the value is 2–8). It is
  reused if already present, so cleaning twice gives the same bytes.
- **`theme-init.js` instead of an inline script.** The saved theme must apply before the first
  paint (no white flash in dark mode), but the CSP blocks inline scripts. A tiny same-origin
  file in `<head>` is allowed by `script-src 'self'`.
- **Trusted Types left out.** `require-trusted-types-for 'script'` was tried. It blocks
  `new Worker(url)` (it needs a `TrustedScriptURL`) and Leaflet's own `innerHTML` for its
  attribution. The app itself never uses HTML sinks: an ESLint rule bans them in `src/`.
- **Meta CSP.** GitHub Pages can't send custom headers, so the CSP is a `<meta>` tag
  injected at build time (`web/csp.config.js`). See [SECURITY.md](../SECURITY.md) for what
  that can't cover.
- **`robots.txt`** is served at `/metascrub/robots.txt`. Crawlers only read `robots.txt` at
  the root of a host, so on a GitHub Pages project site it has no effect. It is kept because
  it is harmless and would work on a custom domain.
