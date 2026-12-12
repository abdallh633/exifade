# Architecture

Exifade is a static website (no backend) plus a Python CLI that ports the same engine.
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
| `anatomy.js` | `buildAnatomy`: the file's blocks in order, from the walkers (image data, EXIF, thumbnail, XMP, IPTC, ICC, text, trailer…), with `blockSeverities` and `segmentWidths` for the anatomy bar |
| `protocol.js` | `PROTOCOL_VERSION`, shared by the worker and the page without pulling the engine into the main bundle |
| `engine.js`, `worker.js` | The Web Worker's request handler and entry point |
| `batch.js`, `zip.js`, `filename.js`, `crc32.js` | Clean-all limits, ZIP (JSZip, STORE, unique names), safe file names, CRC-32 |

### Web UI: `web/src/ui/` (DOM only, calls core through the worker)

`main.js` mounts into the static page in `index.html`. The UI modules are `dropzone`,
`sample` (sample button, empty state), `fileCard` (one card per photo), `findingsList`,
`metadataTable`, `thumbnailPreview`, `map` (Leaflet, opt-in), `cleanPanel`, `options`,
`summaryBar`, `batchBar`, `fileList`, `theme`, `workerClient`, `anatomyBar` (the file
anatomy bar, its tooltip, legend and screen-reader table, and the before/after comparison),
`icons` (Lucide icons drawn with `createElementNS`), `exampleAnatomy` (generated data for
the "How it works" example) and `dom` (safe element helpers: text only goes in through
`textContent`).

### Pages and layout

The site is a Vite multi-page build: the tool (`index.html`), the guide index and four
guides (`guides/**/index.html`) and `404.html`; the list is `HTML_ENTRIES` in
`site.config.js`. The guides load `src/page.js` (styles, theme toggle, example bars) instead
of the tool. `layout.config.js` fills shared placeholders at build time (`<!--layout:header-->`,
`footer`, `breadcrumbs`, `related`, `cta`, `guide-list`, `{{icon:name}}`, `{{logo}}`,
`{{version}}`) and fails the build if one is left. `seo.config.js` writes the title,
description, canonical, Open Graph tags and JSON-LD per page (`WebApplication`,
`CollectionPage`, `Article` with `BreadcrumbList`; the 404 page only gets `noindex`).
Fonts (Inter, JetBrains Mono) are self-hosted from `@fontsource-variable`, Latin only.

### CLI: `cli/exifade_cli/`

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
| `{ id, op: 'ping' }` | `{ id, ok, canReencode, version }` (startup check, with a timeout) |
| `{ id, op: 'analyze', buffer }` | `{ id, ok, result, report, anatomy }` |
| `{ id, op: 'clean', buffer, options }` | `{ id, ok, strip, verify, anatomy }` plus, if the worker has no `OffscreenCanvas` and the file needs redrawing, `needsReencode` and the original `buffer` |
| anything else / an exception | `{ id, ok: false, error }` |

- Buffers are **transferred** (not copied) in both directions.
- Calls run one at a time.
- The protocol has a version (`core/protocol.js`, now 2). If the worker answers the ping
  with another version (an old cached worker), the client uses the page fallback.
- `anatomy` is `null` when the file can't be walked; the UI then leaves the bar out.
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
| Live smoke | `web/e2e/live.spec.js` (`smoke` CI job) | The deployed site sends the security headers, has the CSP, and sample → clean → verified works |

CI (`.github/workflows/ci.yml`): `web` and `cli` → `e2e` → `deploy` (main only) → `smoke`
and `redirect`.

## Hosting

```mermaid
flowchart LR
  push["git push to main"] --> gh["GitHub repository"]
  gh --> ci["GitHub Actions<br/>web · cli · e2e"]
  ci -->|"all green"| deploy["deploy job<br/>wrangler pages deploy web/dist"]
  deploy --> cf["Cloudflare Pages<br/>exifade.pages.dev<br/>+ _headers"]
  cf --> smoke["smoke job<br/>headers + live test"]
  deploy --> redirect["redirect job"]
  redirect --> ghp["GitHub Pages<br/>abdallh633.github.io/exifade/<br/>→ meta refresh to the new site"]
  old["abdallh633/metascrub repo<br/>(old name, same redirect pages)"] --> oldp["abdallh633.github.io/metascrub/<br/>→ meta refresh to the new site"]
```

- **One URL source.** `web/site.config.js` holds `SITE_URL`, `BASE_PATH`, `PROJECT_NAME` and
  `OLD_URL`. Vite's `base`, the canonical / Open Graph / JSON-LD tags, `sitemap.xml`,
  `robots.txt`, the Playwright configs, the CI deploy and the redirect pages all read it.
- **Cloudflare Pages** serves `web/dist` from the root of `exifade.pages.dev`. The deploy is
  a direct upload from CI (Cloudflare never builds the code itself), so nothing reaches the
  site without passing the tests.
- **`_headers`** is written into `dist/` at build by `headersPlugin()` from
  `web/csp.config.js`, the same source as the `<meta>` CSP. The plugin fails the build if
  Cloudflare's limits (100 rules, 2,000 characters a line) would be exceeded.
- **The redirect site** (`redirect-site/`, generated by `npm run build:redirect`) is what
  GitHub Pages serves now: `index.html` and `404.html` with a meta refresh, a canonical link
  and `noindex`, so old links and search results move to the new address. The project was
  called **MetaScrub** until v1.1.0; the separate `abdallh633/metascrub` repo serves a copy
  of these pages at the original address, `abdallh633.github.io/metascrub/`.

## Key design decisions

- **No backend.** Photos are personal data. If they never leave the device, there is nothing
  to leak, store, secure or delete, and nothing to trust. The site is static files on
  Cloudflare Pages, and the CSP makes the browser enforce this.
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
- **CSP as a header and a `<meta>` tag.** Both come from `web/csp.config.js`. The header
  adds `frame-ancestors 'none'`; the meta tag is defence in depth and covers local previews.
  See [SECURITY.md](../SECURITY.md).
- **No `Cross-Origin-Embedder-Policy`.** `require-corp` would make the browser refuse any
  cross-origin resource without a `Cross-Origin-Resource-Policy` header, and the
  OpenStreetMap tile server doesn't send one, so the opt-in map would break. Nothing on the
  page needs cross-origin isolation (no `SharedArrayBuffer`).
- **Referrer policy keeps the origin.** `strict-origin-when-cross-origin` sends the tile
  server only `https://exifade.pages.dev/`, which OSM's tile policy requires;
  `no-referrer` would get tiles blocked.
- **Search basics.** The site is now at the root of its host, so `robots.txt` works.
  `robots.txt` and `sitemap.xml` (the page list `PAGES` in `site.config.js`, `lastmod` =
  build date) are generated at build by `seoPlugin()` in `web/seo.config.js`, which also
  injects the canonical, Open Graph and Twitter tags and a JSON-LD `WebApplication` block.
  JSON-LD is a data block that browsers never execute, so `script-src 'self'` allows it (the
  end-to-end CSP guard confirms 0 violations). Optional search-engine verification files
  (`web/public/google*.html`, `web/public/BingSiteAuth.xml`) are copied to the site as-is.
